use crate::models::audit_log::{AuditAction, AuditContext, AuditEntity};
use crate::services::audit_service::AuditTransaction;
use anyhow::Context;
use chrono::NaiveDate;
use deadpool_tiberius::Pool;
use tiberius::Row;

use crate::models::sales_order::{NewSalesOrder, SalesOrder, UpdateSalesOrder};

/// Shared field mapping for all SalesOrders queries.
fn sales_order_from_row(row: Row) -> anyhow::Result<SalesOrder> {
    Ok(SalesOrder {
        id: row
            .try_get::<i32, _>("Id")?
            .context("Unexpected NULL value for SalesOrder Id")?,
        customer_id: row.try_get::<i32, _>("CustomerId")?,
        order_date: row
            .try_get::<NaiveDate, _>("OrderDate")?
            .context("Unexpected NULL value for SalesOrder OrderDate")?,
        remarks: row.try_get::<&str, _>("Remarks")?.map(str::to_owned),
        order_status_id: row
            .try_get::<i32, _>("OrderStatusId")?
            .context("Unexpected NULL value for SalesOrder OrderStatusId")?,
        total: row
            .try_get::<f64, _>("Total")?
            .context("Unexpected NULL value for SalesOrder Total")?,
        salesman: row.try_get::<i32, _>("Salesman")?,
        po_number: row.try_get::<&str, _>("PONumber")?.map(str::to_owned),
        term_code: row.try_get::<i32, _>("TermCode")?,
        shipper_id: row.try_get::<i32, _>("ShipperId")?,
        user: row.try_get::<i32, _>("User")?,
        employee_id: row.try_get::<i32, _>("EmployeeId")?,
        notes: row.try_get::<&str, _>("Notes")?.map(str::to_owned),
    })
}

pub async fn add_sales_order(
    pool: &Pool,
    audit: &AuditContext,
    mut sales_order: NewSalesOrder,
) -> anyhow::Result<SalesOrder> {
    let mut transaction = AuditTransaction::begin(
        pool,
        audit,
        AuditAction::Create,
        AuditEntity::SalesOrders,
        None,
    )
    .await?;
    let result = async {
        sales_order.order_status_id =
            super::sales_order_entry_service::open_status(transaction.client()).await?;
        sales_order.user = audit.actor_user_id;
        insert_sales_order(transaction.client(), sales_order).await
    }
    .await;

    transaction
        .finish(pool, result, |value| Some(value.id))
        .await
}

pub async fn get_sales_order_by_id(pool: &Pool, id: i32) -> anyhow::Result<Option<SalesOrder>> {
    let mut client = pool
        .get()
        .await
        .context("Failed to retrieve database connection.")?;

    let row = client
        .query(
            r#"
                SELECT
                    Id, CustomerId, OrderDate, Remarks, OrderStatusId,
                    Total, Salesman, PONumber, TermCode, ShipperId,
                    [User], EmployeeId, Notes
                FROM dbo.SalesOrders
                WHERE Id = @P1;
            "#,
            &[&id],
        )
        .await?
        .into_row()
        .await?;

    row.map(sales_order_from_row).transpose()
}

pub async fn get_all_sales_orders(pool: &Pool) -> anyhow::Result<Vec<SalesOrder>> {
    let mut client = pool
        .get()
        .await
        .context("Failed to retrieve database connection.")?;

    let rows = client
        .query(
            r#"
                SELECT
                    Id, CustomerId, OrderDate, Remarks, OrderStatusId,
                    Total, Salesman, PONumber, TermCode, ShipperId,
                    [User], EmployeeId, Notes
                FROM dbo.SalesOrders
                ORDER BY Id;
            "#,
            &[],
        )
        .await?
        .into_first_result()
        .await?;

    rows.into_iter().map(sales_order_from_row).collect()
}

pub async fn update_sales_order(
    pool: &Pool,
    audit: &AuditContext,
    id: i32,
    sales_order: UpdateSalesOrder,
) -> anyhow::Result<Option<SalesOrder>> {
    let mut transaction = AuditTransaction::begin(
        pool,
        audit,
        AuditAction::Update,
        AuditEntity::SalesOrders,
        Some(id),
    )
    .await?;
    let result = Box::pin(async {
        let client = transaction.client();
        let current = client.query("SELECT OrderStatusId FROM dbo.SalesOrders WHERE Id=@P1;", &[&id]).await?.into_row().await?;
        if let Some(current) = current {
            let status: i32 = current.try_get("OrderStatusId")?.context("Missing order status")?;
            anyhow::ensure!(sales_order.order_status_id == status, "Status changes require the fulfillment and invoicing workflow, which is not available yet.");
        }



    let row = client
        .query(
            r#"
                UPDATE dbo.SalesOrders
                SET
                    CustomerId = @P1,
                    OrderDate = @P2,
                    Remarks = @P3,
                    OrderStatusId = @P4,
                    Total = @P5,
                    Salesman = @P6,
                    PONumber = @P7,
                    TermCode = @P8,
                    ShipperId = @P9,
                    [User] = @P10,
                    EmployeeId = @P11,
                    Notes = @P12
                OUTPUT
                    INSERTED.Id, INSERTED.CustomerId, INSERTED.OrderDate, INSERTED.Remarks, INSERTED.OrderStatusId,
                    INSERTED.Total, INSERTED.Salesman, INSERTED.PONumber, INSERTED.TermCode, INSERTED.ShipperId,
                    INSERTED.[User], INSERTED.EmployeeId, INSERTED.Notes
                WHERE Id = @P13;
            "#,
            &[
                &sales_order.customer_id,
                &sales_order.order_date,
                &sales_order.remarks,
                &sales_order.order_status_id,
                &sales_order.total,
                &sales_order.salesman,
                &sales_order.po_number,
                &sales_order.term_code,
                &sales_order.shipper_id,
                &sales_order.user,
                &sales_order.employee_id,
                &sales_order.notes,
                &id,
            ],
        )
        .await?
        .into_row()
        .await?;

    row.map(sales_order_from_row).transpose()

    }).await;
    transaction
        .finish(pool, result, |value| value.as_ref().map(|record| record.id))
        .await
}

pub async fn delete_sales_order_by_id(
    pool: &Pool,
    audit: &AuditContext,
    id: i32,
) -> anyhow::Result<bool> {
    let mut transaction = AuditTransaction::begin(
        pool,
        audit,
        AuditAction::Delete,
        AuditEntity::SalesOrders,
        Some(id),
    )
    .await?;
    let result = Box::pin(async {
        let client = transaction.client();

        let result = client
            .execute("DELETE FROM dbo.SalesOrders WHERE Id = @P1;", &[&id])
            .await
            .context("Failed to delete sales order.")?;

        Ok(result.total() > 0)
    })
    .await;
    transaction
        .finish(pool, result, |deleted| deleted.then_some(id))
        .await
}

pub(super) async fn insert_sales_order(
    client: &mut deadpool_tiberius::Client,
    sales_order: crate::models::sales_order::NewSalesOrder,
) -> anyhow::Result<SalesOrder> {
    let row = client
        .query(
            r#"
                INSERT INTO dbo.SalesOrders (
                    CustomerId, OrderDate, Remarks, OrderStatusId, Total,
                    Salesman, PONumber, TermCode, ShipperId, [User],
                    EmployeeId, Notes
                )
                OUTPUT
                    INSERTED.Id, INSERTED.CustomerId, INSERTED.OrderDate, INSERTED.Remarks, INSERTED.OrderStatusId,
                    INSERTED.Total, INSERTED.Salesman, INSERTED.PONumber, INSERTED.TermCode, INSERTED.ShipperId,
                    INSERTED.[User], INSERTED.EmployeeId, INSERTED.Notes
                VALUES (
                    @P1, @P2, @P3, @P4, @P5, @P6, @P7, @P8, @P9, @P10,
                    @P11, @P12
                );
            "#,
            &[
                &sales_order.customer_id,
                &sales_order.order_date,
                &sales_order.remarks,
                &sales_order.order_status_id,
                &sales_order.total,
                &sales_order.salesman,
                &sales_order.po_number,
                &sales_order.term_code,
                &sales_order.shipper_id,
                &sales_order.user,
                &sales_order.employee_id,
                &sales_order.notes,
            ],
        )
        .await?
        .into_row()
        .await?
        .context("SalesOrder inserted, but no record is returned")?;

    sales_order_from_row(row)
}
