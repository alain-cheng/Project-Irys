use super::{
    customer_service, order_status_service, sales_order_entry_service, sales_order_service,
};
use crate::models::audit_log::AuditContext;
use anyhow::Context;
use serde_json::json;
use uuid::Uuid;

#[test]
#[ignore = "requires upgraded local IRYS_Dev SQL Server; retains audit evidence for temporary archive fixtures"]
fn local_database_customer_archive_roundtrip() {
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
        let marker = format!("CUSTOMER ARCHIVE TEST {}", Uuid::new_v4());
        let mut customer_id = None;
        let mut order_id = None;
        let result: anyhow::Result<()> = async {
            let customer = customer_service::add_customer(&pool, &audit, serde_json::from_value(json!({"companyName":marker}))?).await?;
            customer_id = Some(customer.id);
            anyhow::ensure!(!customer.is_archived, "New customers must default to active");
            let open = order_status_service::get_all_order_statuses(&pool).await?.into_iter().find(|status| status.status_name == "OPEN").context("OPEN status required")?.id;
            let order = sales_order_service::add_sales_order(&pool,&audit,serde_json::from_value(json!({"customerId":customer.id,"orderStatusId":open}))?).await?;
            order_id = Some(order.id);
            let mut archive_audit = audit.clone(); archive_audit.correlation_id = Uuid::new_v4();
            anyhow::ensure!(customer_service::archive_customer(&pool,&archive_audit,customer.id).await?);
            let archived = customer_service::get_customer_by_id(&pool,customer.id).await?.context("Archiving deleted the customer")?;
            anyhow::ensure!(archived.is_archived && archived.company_name == customer.company_name);
            anyhow::ensure!(!customer_service::get_all_customers(&pool).await?.iter().any(|record| record.id == customer.id));
            anyhow::ensure!(sales_order_service::get_sales_order_by_id(&pool,order.id).await?.unwrap().customer_id == Some(customer.id));
            anyhow::ensure!(customer_service::archive_customer(&pool,&audit,customer.id).await?, "Repeated archive should succeed");
            let updated = customer_service::update_customer(&pool,&audit,customer.id,serde_json::from_value(serde_json::to_value(&archived)?)?).await?.unwrap();
            anyhow::ensure!(updated.is_archived, "Normal edits must not restore archived records");
            let error = sales_order_entry_service::create(&pool,&audit,serde_json::from_value(json!({"customerId":customer.id,"orderDate":"2026-12-29","items":[{"itemCode":1,"quantity":1,"expectedUnitPrice":0}]}))?).await.err().context("Archived customer accepted for a new Sales Order")?;
            anyhow::ensure!(error.to_string().contains("archived"));
            let mut client = pool.get().await?;
            let count: i32 = client.query("SELECT COUNT(*) AS n FROM dbo.AuditLogs WHERE CorrelationId=@P1 AND EntityType='Customers' AND Action='UPDATE' AND Outcome='SUCCESS' AND JSON_VALUE(BeforeData,'$.isArchived')='false' AND JSON_VALUE(AfterData,'$.isArchived')='true';", &[&archive_audit.correlation_id]).await?.into_row().await?.unwrap().try_get("n")?.unwrap();
            anyhow::ensure!(count == 1, "Archive must be visible in audit records");
            drop(client);
            anyhow::ensure!(!customer_service::archive_customer(&pool,&audit,-1).await?);
            Ok(())
        }.await;
        let mut client = pool.get().await.unwrap();
        if let Some(id) = order_id {
            client
                .execute("DELETE FROM dbo.SalesOrders WHERE Id=@P1;", &[&id])
                .await
                .unwrap();
        }
        if let Some(id) = customer_id {
            client
                .execute("DELETE FROM dbo.Customers WHERE Id=@P1;", &[&id])
                .await
                .unwrap();
        }
        drop(client);
        result.unwrap();
    });
}
