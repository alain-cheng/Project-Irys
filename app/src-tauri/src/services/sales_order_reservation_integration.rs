use super::{
    item_service, order_status_service, sales_order_detail_service,
    sales_order_reservation_service, sales_order_service,
};
use crate::models::{audit_log::AuditContext, sales_order_reservation::ConfirmReservation};
use anyhow::Context;
use serde_json::json;
use uuid::Uuid;

fn request(
    quantity: f64,
    expected: Option<f64>,
    closed: bool,
    status: Option<bool>,
) -> ConfirmReservation {
    ConfirmReservation {
        invoiced: quantity,
        expected_invoiced: expected,
        expected_is_closed: closed,
        is_closed_override: status,
    }
}

#[test]
#[ignore = "requires upgraded local IRYS_Dev SQL Server; retains audit records for temporary reservation fixtures"]
fn local_database_reservation_roundtrip() {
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
        let audit = AuditContext::anonymous();
        let suffix = Uuid::new_v4().simple().to_string();
        let marker = format!("RESERVATION TEST {suffix}");
        let trigger = format!("reservation_test_{}", &suffix[..16]);
        let mut item_id = None;
        let mut order_ids = Vec::new();
        let mut detail_ids = Vec::new();
        let result: anyhow::Result<()> = async {
            let mut client = pool.get().await?;
            let unit: i32 = client.query("SELECT TOP (1) UnitCode FROM dbo.Units WHERE AllowsFractional=1 ORDER BY UnitCode;", &[]).await?.into_row().await?.context("Measured unit required")?.try_get("UnitCode")?.context("Missing unit")?;
            drop(client);
            let item = item_service::add_item(&pool, &audit, serde_json::from_value(json!({"itemName":marker,"unitCode":unit,"unitsInStock":3.0,"sellingPrice":10}))?).await?;
            item_id = Some(item.item_code);
            // Quick stock edits change only counts and reject stale snapshots, including reservation changes.
            let adjusted = item_service::update_item_stock(&pool, &audit, item.item_code,
                serde_json::from_value(json!({"unitsInStock":3.125,"returnStocks":2,"expectedUnitsInStock":3,"expectedReturnStocks":0}))?).await?;
            anyhow::ensure!(adjusted.units_in_stock == 3.125 && adjusted.return_stocks == Some(2)
                && adjusted.item_name == item.item_name && adjusted.selling_price == item.selling_price && adjusted.unit_code == item.unit_code);
            item_service::update_item_stock(&pool, &audit, item.item_code,
                serde_json::from_value(json!({"unitsInStock":4,"returnStocks":0,"expectedUnitsInStock":3,"expectedReturnStocks":0}))?).await.err().context("Stale stock update accepted")?;
            item_service::update_item_stock(&pool, &audit, item.item_code,
                serde_json::from_value(json!({"unitsInStock":3,"returnStocks":0,"expectedUnitsInStock":3.125,"expectedReturnStocks":2}))?).await?;
            let open = order_status_service::get_all_order_statuses(&pool).await?.into_iter().find(|status| status.status_name == "OPEN").context("OPEN status required")?.id;
            for _ in 0..2 {
                let order = sales_order_service::add_sales_order(&pool, &audit, serde_json::from_value(json!({"orderStatusId":open,"poNumber":marker}))?).await?;
                order_ids.push(order.id);
                let detail = sales_order_detail_service::add_sales_order_detail(&pool, &audit, serde_json::from_value(json!({"salesOrderId":order.id,"itemCode":item.item_code,"quantity":4,"unitPrice":10}))?).await?;
                detail_ids.push(detail.id);
            }
            // Parent status and invoice guards must reject edits before stock changes.
            let id = detail_ids[0];
            let closed_status = order_status_service::get_all_order_statuses(&pool).await?.into_iter().find(|status| status.status_name == "CLOSED").context("CLOSED status required")?.id;
            let mut client = pool.get().await?;
            client.execute("UPDATE dbo.SalesOrders SET OrderStatusId=@P1 WHERE Id=@P2;", &[&closed_status,&order_ids[0]]).await?;
            drop(client);
            sales_order_reservation_service::confirm(&pool,&audit,id,request(1.0,Some(0.0),false,None)).await.err().context("Non-OPEN order accepted reservation")?;
            let mut client = pool.get().await?;
            client.execute("UPDATE dbo.SalesOrders SET OrderStatusId=@P1 WHERE Id=@P2;", &[&open,&order_ids[0]]).await?;
            client.execute("INSERT INTO dbo.Orders (SalesOrderId, TermCode) VALUES (@P1, NULL);", &[&order_ids[0]]).await?;
            drop(client);
            sales_order_reservation_service::confirm(&pool,&audit,id,request(1.0,Some(0.0),false,None)).await.err().context("Invoiced order accepted reservation")?;
            let mut client = pool.get().await?;
            client.execute("DELETE FROM dbo.Orders WHERE SalesOrderId=@P1;", &[&order_ids[0]]).await?;
            drop(client);
            let mut confirmation = audit.clone(); confirmation.correlation_id = Uuid::new_v4();
            let detail = sales_order_reservation_service::confirm(&pool,&confirmation,id,request(1.25,Some(0.0),false,None)).await?;
            anyhow::ensure!(detail.invoiced == Some(1.25) && !detail.is_closed);
            anyhow::ensure!(item_service::get_item_by_id(&pool,item.item_code).await?.unwrap().units_in_stock == 1.75);
            item_service::update_item_stock(&pool, &audit, item.item_code,
                serde_json::from_value(json!({"unitsInStock":3,"returnStocks":0,"expectedUnitsInStock":3,"expectedReturnStocks":0}))?).await.err().context("Stock dialog overwrote reservation changes")?;
            anyhow::ensure!(item_service::get_item_by_id(&pool,item.item_code).await?.unwrap().units_in_stock == 1.75);
            let mut client = pool.get().await?;
            let count: i32 = client.query("SELECT COUNT(*) AS n FROM dbo.AuditLogs WHERE CorrelationId=@P1 AND Action='UPDATE' AND Outcome='SUCCESS' AND EntityType IN ('Items','SalesOrderDetails');", &[&confirmation.correlation_id]).await?.into_row().await?.unwrap().try_get("n")?.unwrap();
            anyhow::ensure!(count == 2, "Both table updates must share audited correlation");
            drop(client);
            sales_order_reservation_service::confirm(&pool,&audit,id,request(1.25,Some(1.25),false,None)).await?;
            anyhow::ensure!(item_service::get_item_by_id(&pool,item.item_code).await?.unwrap().units_in_stock == 1.75, "Repeat must not deduct twice");
            sales_order_reservation_service::confirm(&pool,&audit,id,request(4.0,Some(1.25),false,None)).await.err().context("Over-reservation accepted")?;
            sales_order_reservation_service::confirm(&pool,&audit,id,request(2.0,Some(0.0),false,None)).await.err().context("Stale edit accepted")?;
            let closed = sales_order_reservation_service::confirm(&pool,&audit,id,request(2.5,Some(1.25),false,Some(true))).await?;
            anyhow::ensure!(closed.is_closed);
            let reopened = sales_order_reservation_service::confirm(&pool,&audit,id,request(1.0,Some(2.5),true,Some(false))).await?;
            anyhow::ensure!(!reopened.is_closed && item_service::get_item_by_id(&pool,item.item_code).await?.unwrap().units_in_stock == 2.0);
            sales_order_detail_service::delete_sales_order_detail_by_id(&pool,&audit,id).await.err().context("Reserved detail deletion accepted")?;

            // Reject the child item audit INSERT after both updates; all changes must roll back.
            let mut client = pool.get().await?;
            client.simple_query(format!("CREATE TRIGGER dbo.[{trigger}] ON dbo.AuditLogs AFTER INSERT AS BEGIN SET NOCOUNT ON; IF EXISTS (SELECT 1 FROM inserted WHERE EntityType='Items' AND Action='UPDATE' AND Outcome='SUCCESS' AND EntityId={}) THROW 51010, 'Forced reservation audit failure', 1; END;",item.item_code)).await?.into_results().await?;
            drop(client);
            sales_order_reservation_service::confirm(&pool,&audit,id,request(2.0,Some(1.0),false,None)).await.err().context("Audit failure did not reject update")?;
            anyhow::ensure!(item_service::get_item_by_id(&pool,item.item_code).await?.unwrap().units_in_stock == 2.0);
            anyhow::ensure!(sales_order_detail_service::get_sales_order_detail_by_id(&pool,id).await?.unwrap().invoiced == Some(1.0));
            let mut client = pool.get().await?;
            client.simple_query(format!("DROP TRIGGER dbo.[{trigger}];")).await?.into_results().await?;
            drop(client);
            sales_order_reservation_service::confirm(&pool,&audit,id,request(0.0,Some(1.0),false,None)).await?;
            // Different orders compete for three units; only one can reserve two.
            let competing_pool = pool.clone();
            let competing_audit = audit.clone();
            let competing_id = detail_ids[0];
            let first_task = tauri::async_runtime::spawn(async move {
                sales_order_reservation_service::confirm(&competing_pool, &competing_audit, competing_id, request(2.0,Some(0.0),false,None)).await
            });
            let second = sales_order_reservation_service::confirm(&pool,&audit,detail_ids[1],request(2.0,Some(0.0),false,None)).await;
            let first = first_task.await?;
            anyhow::ensure!(first.is_ok() != second.is_ok(), "Competing reservations oversold stock");
            anyhow::ensure!(item_service::get_item_by_id(&pool,item.item_code).await?.unwrap().units_in_stock == 1.0);
            Ok(())
        }.await;
        let mut client = pool.get().await.unwrap();
        client
            .simple_query(format!(
                "IF OBJECT_ID('dbo.{trigger}','TR') IS NOT NULL DROP TRIGGER dbo.[{trigger}];"
            ))
            .await
            .unwrap()
            .into_results()
            .await
            .unwrap();
        for id in detail_ids {
            client
                .execute("DELETE FROM dbo.SalesOrderDetails WHERE Id=@P1;", &[&id])
                .await
                .unwrap();
        }
        for id in order_ids {
            client
                .execute("DELETE FROM dbo.SalesOrders WHERE Id=@P1;", &[&id])
                .await
                .unwrap();
        }
        if let Some(id) = item_id {
            client
                .execute("DELETE FROM dbo.Items WHERE ItemCode=@P1;", &[&id])
                .await
                .unwrap();
        }
        drop(client);
        result.unwrap();
    });
}
