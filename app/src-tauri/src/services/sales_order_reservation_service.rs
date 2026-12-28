use super::{
    audit_service::AuditTransaction, sales_order_detail_service::sales_order_detail_from_row,
    sales_order_entry_service::quantity_decimal,
};
use crate::models::{
    audit_log::{AuditAction, AuditContext, AuditEntity},
    sales_order_detail::SalesOrderDetail,
    sales_order_reservation::ConfirmReservation,
};
use anyhow::Context;
use deadpool_tiberius::Pool;
use rust_decimal::Decimal;
use std::str::FromStr;

fn reservation_change(
    ordered: f64,
    previous: f64,
    available: f64,
    fractional: bool,
    request: &ConfirmReservation,
) -> anyhow::Result<(Decimal, bool)> {
    anyhow::ensure!(
        request.invoiced.is_finite() && request.invoiced >= 0.0 && request.invoiced <= ordered,
        "Invoiced must be between zero and the requested quantity."
    );
    if request.invoiced > 0.0 {
        quantity_decimal(request.invoiced, fractional)?;
    }
    let next = Decimal::from_str(&request.invoiced.to_string())?;
    let stock = Decimal::from_str(&available.to_string())?
        + Decimal::from_str(&previous.to_string())?
        - next;
    anyhow::ensure!(
        stock >= Decimal::ZERO,
        "Insufficient available stock for this reservation."
    );
    Ok((
        stock,
        request
            .is_closed_override
            .unwrap_or(request.invoiced == ordered),
    ))
}

pub async fn confirm(
    pool: &Pool,
    audit: &AuditContext,
    id: i32,
    request: ConfirmReservation,
) -> anyhow::Result<SalesOrderDetail> {
    let mut tx = AuditTransaction::begin(
        pool,
        audit,
        AuditAction::Update,
        AuditEntity::SalesOrderDetails,
        Some(id),
    )
    .await?;
    let result = Box::pin(async {
        let row = tx.client().query(
            "SELECT SalesOrderId, ItemCode, CAST(Quantity AS float) AS Quantity, CAST(Invoiced AS float) AS Invoiced, isClosed, CAST(ReservedQuantity AS float) AS ReservedQuantity FROM dbo.SalesOrderDetails WITH (UPDLOCK,HOLDLOCK) WHERE Id=@P1;", &[&id]
        ).await?.into_row().await?.context("Sales order detail no longer exists. Refresh the order.")?;
        let order_id: i32 = row.try_get("SalesOrderId")?.context("Detail has no Sales Order.")?;
        let item_id: i32 = row.try_get("ItemCode")?.context("Detail has no item.")?;
        let ordered: f64 = row.try_get("Quantity")?.context("Missing requested quantity")?;
        let old_invoiced: Option<f64> = row.try_get("Invoiced")?;
        let old_closed: bool = row.try_get("isClosed")?.context("Missing detail status")?;
        let previous: f64 = row.try_get("ReservedQuantity")?.context("Missing reserved quantity")?;
        anyhow::ensure!(old_invoiced == request.expected_invoiced && old_closed == request.expected_is_closed,
            "This detail was changed by another user. Reload the Sales Order before confirming.");
        let order = tx.client().query("SELECT s.StatusName FROM dbo.SalesOrders o WITH (UPDLOCK,HOLDLOCK) JOIN dbo.OrderStatuses s ON s.Id=o.OrderStatusId WHERE o.Id=@P1;", &[&order_id])
            .await?.into_row().await?.context("Sales Order no longer exists.")?;
        anyhow::ensure!(order.try_get::<&str,_>("StatusName")?.unwrap_or("").trim().eq_ignore_ascii_case("OPEN"), "Only OPEN Sales Orders can change reservations.");
        let invoice = tx.client().query("SELECT TOP (1) Id FROM dbo.Orders WITH (UPDLOCK,HOLDLOCK) WHERE SalesOrderId=@P1;", &[&order_id]).await?.into_row().await?;
        anyhow::ensure!(invoice.is_none(), "This Sales Order already has an invoice; its reservations cannot be changed here.");
        let before_item = tx.capture_update(AuditEntity::Items, item_id).await?;
        let item = tx.client().query("SELECT CAST(i.UnitsInStock AS float) AS Stock, i.isDiscontinued, CAST(COALESCE(u.AllowsFractional,0) AS bit) AS Fractional FROM dbo.Items i WITH (UPDLOCK,HOLDLOCK) LEFT JOIN dbo.Units u ON u.UnitCode=i.UnitCode WHERE i.ItemCode=@P1;", &[&item_id]).await?.into_row().await?.context("Item no longer exists.")?;
        let stock: f64 = item.try_get("Stock")?.context("Missing item stock")?;
        let discontinued: bool = item.try_get("isDiscontinued")?.unwrap_or(false);
        anyhow::ensure!(!discontinued || request.invoiced <= previous, "Cannot increase a reservation for a discontinued item.");
        let fractional: bool = item.try_get("Fractional")?.unwrap_or(false);
        let (next_stock, closed) = reservation_change(ordered, previous, stock, fractional, &request)?;
        let stock_text = next_stock.to_string();
        let quantity_text = request.invoiced.to_string();
        tx.client().execute("UPDATE dbo.Items SET UnitsInStock=CAST(@P1 AS decimal(18,3)) WHERE ItemCode=@P2;", &[&stock_text, &item_id]).await?;
        let row = tx.client().query(
            "UPDATE dbo.SalesOrderDetails SET Invoiced=CAST(@P1 AS decimal(18,3)), ReservedQuantity=CAST(@P1 AS decimal(18,3)), isClosed=@P2 OUTPUT INSERTED.Id, INSERTED.SalesOrderId, CAST(INSERTED.Quantity AS float) AS Quantity, INSERTED.ItemCode, INSERTED.UnitPrice, INSERTED.Amount, CAST(INSERTED.Invoiced AS float) AS Invoiced, INSERTED.isClosed, INSERTED.SDisc1, INSERTED.SDisc2, INSERTED.SDisc3, INSERTED.SDisc4, INSERTED.SDisc5, INSERTED.SDisc6, INSERTED.SDisc7, INSERTED.SDisc8, INSERTED.SDisc9, INSERTED.SDisc10, INSERTED.SDiscId WHERE Id=@P3;",
            &[&quantity_text, &closed, &id]
        ).await?.into_row().await?.context("Detail disappeared during confirmation")?;
        tx.record_updated(audit, AuditEntity::Items, item_id, before_item).await?;
        sales_order_detail_from_row(row)
    }).await;
    tx.finish(pool, result, |detail| Some(detail.id)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    fn request(quantity: f64, status: Option<bool>) -> ConfirmReservation {
        ConfirmReservation {
            invoiced: quantity,
            expected_invoiced: Some(0.0),
            expected_is_closed: false,
            is_closed_override: status,
        }
    }
    #[test]
    fn confirmation_adjusts_only_the_difference_and_derives_status() {
        assert_eq!(
            reservation_change(10.0, 0.0, 20.0, false, &request(6.0, None)).unwrap(),
            (Decimal::from(14), false)
        );
        assert_eq!(
            reservation_change(10.0, 6.0, 14.0, false, &request(10.0, None)).unwrap(),
            (Decimal::from(10), true)
        );
        assert_eq!(
            reservation_change(10.0, 10.0, 10.0, false, &request(10.0, None)).unwrap(),
            (Decimal::from(10), true)
        );
        assert_eq!(
            reservation_change(10.0, 10.0, 10.0, false, &request(4.0, Some(true))).unwrap(),
            (Decimal::from(16), true)
        );
        assert!(
            !reservation_change(10.0, 10.0, 10.0, false, &request(10.0, Some(false)))
                .unwrap()
                .1
        );
        assert_eq!(
            reservation_change(10.0, 4.0, 16.0, false, &request(0.0, None)).unwrap(),
            (Decimal::from(20), false)
        );
    }
    #[test]
    fn rejects_invalid_quantities_and_shortages_and_supports_fractional_stock() {
        for quantity in [-1.0, 11.0, f64::NAN, f64::INFINITY, 1.0001, 0.5] {
            assert!(reservation_change(10.0, 0.0, 20.0, false, &request(quantity, None)).is_err());
        }
        assert!(reservation_change(10.0, 0.0, 2.0, true, &request(3.0, None)).is_err());
        assert_eq!(
            reservation_change(2.5, 0.0, 3.0, true, &request(2.5, None)).unwrap(),
            (Decimal::from_str("0.5").unwrap(), true)
        );
    }
}
