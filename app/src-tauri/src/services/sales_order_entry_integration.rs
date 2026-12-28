
use super::{
    audit_service::AuditTransaction, auth_service, customer_service, item_service,
    sales_order_detail_service, sales_order_entry_service, sales_order_service, unit_service,
};
use crate::{
    auth::AuthSession,
    models::{
        audit_log::{AuditAction, AuditContext, AuditEntity},
        user::{LoginRequest, RegistrationRequest},
    },
};
use anyhow::Context;
use serde_json::json;
use uuid::Uuid;

#[test]
#[ignore = "requires local IRYS_Dev SQL Server; retains inactive test user and audit evidence"]
fn local_database_sales_order_entry_roundtrip() {
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(run)
        .unwrap()
        .join()
        .unwrap();
}

fn run() {
    tauri::async_runtime::block_on(async {
        let pool = crate::config::database::create_connection_pool().unwrap();
        let suffix = Uuid::new_v4().simple().to_string();
        let marker = format!("SO ENTRY TEST {}", &suffix[..10]);
        let username = format!("so_entry_test_{}", &suffix[..12]);
        let password = format!("Temporary fixture {}", Uuid::new_v4());
        let user = auth_service::register(
            &pool,
            RegistrationRequest {
                username: username.clone(),
                password: password.clone(),
            },
        )
        .await
        .unwrap();
        let session = AuthSession::default();
        let cleanup = AuditContext::anonymous();
        let mut customer_id = None;
        let mut item_ids = Vec::new();
        let mut order_id = None;
        let result: anyhow::Result<()> = async {
            auth_service::login(&pool, &session, LoginRequest { username, password }).await?;
            let audit = auth_service::authorize(&pool, &session, "sales_orders.create", None).await?;
            auth_service::authorize(&pool, &session, "so_details.create", None).await?;
            let units = unit_service::get_all_units(&pool).await?;
            let kilograms = units.iter().find(|unit| unit.unit_name == "Kilogram" && unit.allows_fractional).context("Seeded fractional Kilogram unit required")?.unit_code;
            let pieces = units.iter().find(|unit| unit.unit_name == "Piece" && !unit.allows_fractional).context("Seeded whole Piece unit required")?.unit_code;
            let customer = customer_service::add_customer(&pool, &audit, serde_json::from_value(json!({"companyName":marker}))?).await?;
            customer_id = Some(customer.id);
            let measured = item_service::add_item(&pool, &audit, serde_json::from_value(json!({"itemName":format!("{marker} kg"),"unitCode":kilograms,"sellingPrice":10.125,"unitsInStock":0}))?).await?;
            item_ids.push(measured.item_code);
            let chair = item_service::add_item(&pool, &audit, serde_json::from_value(json!({"itemName":format!("{marker} chair"),"unitCode":pieces,"sellingPrice":2500,"unitsInStock":1}))?).await?;
            item_ids.push(chair.item_code);
            let payload = json!({"customerId":customer.id,"orderDate":"2026-11-30","poNumber":marker,"notes":"Telephone request",
                "items":[{"itemCode":measured.item_code,"quantity":2.5,"expectedUnitPrice":10.125},{"itemCode":chair.item_code,"quantity":2,"expectedUnitPrice":2500}]});
            let created = sales_order_entry_service::create(&pool, &audit, serde_json::from_value(payload.clone())?).await?;
            order_id = Some(created.id);
            anyhow::ensure!(created.total == 5025.33 && created.customer_id == Some(customer.id) && created.user == Some(user.user_id));
            let status = super::order_status_service::get_order_status_by_id(&pool, created.order_status_id).await?.context("Missing status")?;
            anyhow::ensure!(status.status_name == "OPEN");
            let details = sales_order_detail_service::get_sales_order_details_by_sales_order_id(&pool, created.id).await?;
            anyhow::ensure!(details.len() == 2 && details[0].quantity == 2.5 && details[0].unit_price == 10.13 && details[0].amount == Some(25.33));
            for detail in &details {
                anyhow::ensure!(!detail.is_closed && detail.invoiced == Some(0.0) && detail.s_disc_id == "Net");
                anyhow::ensure!([detail.s_disc1,detail.s_disc2,detail.s_disc3,detail.s_disc4,detail.s_disc5,detail.s_disc6,detail.s_disc7,detail.s_disc8,detail.s_disc9,detail.s_disc10].iter().all(|value| *value == Some(0)));
            }
            anyhow::ensure!(item_service::get_item_by_id(&pool, chair.item_code).await?.context("Missing chair")?.units_in_stock == 1.0);
            let mut client = pool.get().await?;
            let count: i32 = client.query("SELECT COUNT(*) AS n FROM dbo.AuditLogs WHERE CorrelationId=@P1 AND Action='CREATE' AND Outcome='SUCCESS' AND EntityType IN ('SalesOrders','SalesOrderDetails');", &[&audit.correlation_id]).await?.into_row().await?.context("Missing audit count")?.get("n").context("Missing count")?;
            anyhow::ensure!(count == 3, "Parent and child audit events must share one correlation ID");
            drop(client);

            for (field, value) in [("quantity", json!(0.5)), ("quantity", json!(0)), ("quantity", json!(1.0001)), ("expectedUnitPrice", json!(2499))] {
                let mut invalid = payload.clone(); invalid["items"][1][field] = value;
                let mut attempt = audit.clone(); attempt.correlation_id = Uuid::new_v4();
                sales_order_entry_service::create(&pool, &attempt, serde_json::from_value(invalid)?).await.err().context("Invalid order was accepted")?;
            }
            let mut duplicate = payload.clone(); duplicate["items"][1] = duplicate["items"][0].clone();
            sales_order_entry_service::create(&pool, &audit, serde_json::from_value(duplicate)?).await.err().context("Duplicate item was accepted")?;

            // A test-only trigger rejects the SECOND child's audit INSERT. Scope it
            // to this test actor and item; it cannot affect existing application data.
            let trigger = format!("so_entry_test_{}", &suffix[..16]);
            let sql = format!("CREATE TRIGGER dbo.[{trigger}] ON dbo.AuditLogs AFTER INSERT AS BEGIN SET NOCOUNT ON; IF EXISTS (SELECT 1 FROM inserted WHERE ActorUserId={} AND EntityType='SalesOrderDetails' AND TRY_CONVERT(int,JSON_VALUE(AfterData,'$.ItemCode'))={}) THROW 51010, 'Forced test audit failure', 1; END;", user.user_id, chair.item_code);
            let mut client = pool.get().await?;
            client.simple_query(sql).await?.into_results().await?;
            drop(client);
            let mut failure = audit.clone(); failure.correlation_id = Uuid::new_v4();
            let rejected = sales_order_entry_service::create(&pool, &failure, serde_json::from_value(payload.clone())?).await;
            let mut client = pool.get().await?;
            client.simple_query(format!("DROP TRIGGER dbo.[{trigger}];")).await?.into_results().await?;
            anyhow::ensure!(rejected.is_err(), "Failed child audit did not reject the order");
            let count: i32 = client.query("SELECT COUNT(*) AS n FROM dbo.AuditLogs WHERE CorrelationId=@P1 AND Outcome='SUCCESS';", &[&failure.correlation_id]).await?.into_row().await?.context("Missing rollback audit result")?.get("n").context("Missing count")?;
            anyhow::ensure!(count == 0, "Rolled-back child audit entries survived");
            let count: i32 = client.query("SELECT COUNT(*) AS n FROM dbo.SalesOrders WHERE PONumber=@P1;", &[&marker]).await?.into_row().await?.context("Missing order count")?.get("n").context("Missing count")?;
            anyhow::ensure!(count == 1, "A failed save left an extra Sales Order");
            drop(client);
            // The existing update endpoint must not bypass the pending fulfillment workflow.
            let mut update = serde_json::to_value(&created)?; update["orderStatusId"] = json!(1);
            sales_order_service::update_sales_order(&pool, &audit, created.id, serde_json::from_value(update)?).await.err().context("Order closed without fulfillment")?;
            Ok(())
        }.await;

        if let Some(id) = order_id {
            for detail in
                sales_order_detail_service::get_sales_order_details_by_sales_order_id(&pool, id)
                    .await
                    .unwrap()
            {
                sales_order_detail_service::delete_sales_order_detail_by_id(
                    &pool, &cleanup, detail.id,
                )
                .await
                .unwrap();
            }
            sales_order_service::delete_sales_order_by_id(&pool, &cleanup, id)
                .await
                .unwrap();
        }
        for id in item_ids.into_iter().rev() {
            item_service::delete_item_by_id(&pool, &cleanup, id)
                .await
                .unwrap();
        }
        if let Some(id) = customer_id {
            customer_service::delete_customer_by_id(&pool, &cleanup, id)
                .await
                .unwrap();
        }
        let mut tx = AuditTransaction::begin(
            &pool,
            &cleanup,
            AuditAction::Update,
            AuditEntity::Users,
            Some(user.user_id),
        )
        .await
        .unwrap();
        let disabled = tx
            .client()
            .execute(
                "UPDATE dbo.Users SET isActive=0 WHERE UserId=@P1;",
                &[&user.user_id],
            )
            .await
            .map(|_| user.user_id)
            .map_err(Into::into);
        tx.finish(&pool, disabled, |id| Some(*id)).await.unwrap();
        auth_service::logout(&pool, &session).await.unwrap();
        result.unwrap();
    });
}
