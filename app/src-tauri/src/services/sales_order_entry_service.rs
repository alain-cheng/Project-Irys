use super::{audit_service::AuditTransaction, sales_order_detail_service, sales_order_service};
use crate::models::{
    audit_log::{AuditAction, AuditContext, AuditEntity},
    sales_order::{NewSalesOrder, SalesOrder},
    sales_order_detail::NewSalesOrderDetail,
    sales_order_entry::CreateSalesOrder,
};
use anyhow::Context;
use deadpool_tiberius::{Client, Pool};
use rust_decimal::{prelude::ToPrimitive, Decimal, RoundingStrategy};
use std::{collections::HashSet, str::FromStr};

pub fn quantity_decimal(quantity: f64, allows_fractional: bool) -> anyhow::Result<Decimal> {
    anyhow::ensure!(
        quantity.is_finite() && quantity > 0.0 && quantity <= 1_000_000_000.0,
        "Quantity must be greater than zero and at most 1,000,000,000."
    );
    let decimal = Decimal::from_str(&quantity.to_string())?.normalize();
    anyhow::ensure!(
        decimal.scale() <= 3,
        "Quantity supports at most three decimal places."
    );
    anyhow::ensure!(
        allows_fractional || decimal.fract().is_zero(),
        "This unit requires a whole-number quantity."
    );
    Ok(decimal)
}

pub fn money(value: f64) -> anyhow::Result<Decimal> {
    anyhow::ensure!(
        value.is_finite() && (0.0..=9_000_000_000_000.0).contains(&value),
        "Price or total is outside the supported range."
    );
    Ok(Decimal::from_str(&value.to_string())?
        .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero))
}

pub(super) async fn open_status(client: &mut Client) -> anyhow::Result<i32> {
    let rows = client.query("SELECT Id FROM dbo.OrderStatuses WITH (HOLDLOCK) WHERE UPPER(LTRIM(RTRIM(StatusName))) = 'OPEN';", &[]).await?.into_first_result().await?;
    anyhow::ensure!(
        rows.len() == 1,
        "Exactly one OPEN order status must be configured."
    );
    rows[0].try_get("Id")?.context("Missing OPEN status ID")
}

pub(super) async fn validate_quantity_for_item(
    client: &mut Client,
    item_code: Option<i32>,
    quantity: f64,
    invoiced: Option<f64>,
) -> anyhow::Result<()> {
    let id = item_code.context("Select an item for each order line.")?;
    let row = client.query("SELECT CAST(COALESCE(u.AllowsFractional, 0) AS bit) AS AllowsFractional FROM dbo.Items i LEFT JOIN dbo.Units u ON u.UnitCode=i.UnitCode WHERE i.ItemCode=@P1;", &[&id])
        .await?.into_row().await?.context("Selected item no longer exists.")?;
    let fractional: bool = row.try_get("AllowsFractional")?.unwrap_or(false);
    quantity_decimal(quantity, fractional)?;
    if let Some(invoiced) = invoiced {
        anyhow::ensure!(
            invoiced.is_finite() && invoiced >= 0.0 && invoiced <= quantity,
            "Invoiced quantity must be between zero and the ordered quantity."
        );
        if invoiced > 0.0 {
            quantity_decimal(invoiced, fractional)?;
        }
    }
    Ok(())
}

pub async fn create(
    pool: &Pool,
    audit: &AuditContext,
    request: CreateSalesOrder,
) -> anyhow::Result<SalesOrder> {
    let mut tx = AuditTransaction::begin(
        pool,
        audit,
        AuditAction::Create,
        AuditEntity::SalesOrders,
        None,
    )
    .await?;
    let result = Box::pin(async {
        anyhow::ensure!(!request.items.is_empty() && request.items.len() <= 200, "A Sales Order must contain between 1 and 200 items.");
        anyhow::ensure!(request.po_number.as_ref().map_or(true, |value| value.chars().count() <= 100), "PO number must contain at most 100 characters.");
        anyhow::ensure!(request.remarks.as_ref().map_or(0, String::len) <= 10_000 && request.notes.as_ref().map_or(0, String::len) <= 10_000, "Remarks and notes must not exceed 10,000 characters each.");
        let customer = tx.client().query("SELECT Id FROM dbo.Customers WITH (HOLDLOCK) WHERE Id=@P1 AND isArchived=0;", &[&request.customer_id]).await?.into_row().await?;
        anyhow::ensure!(customer.is_some(), "Selected customer does not exist or is archived. Refresh the customer list.");
        let status = open_status(tx.client()).await?;
        let mut seen = HashSet::new();
        let mut lines = Vec::with_capacity(request.items.len());
        let mut total = Decimal::ZERO;
        for line in request.items {
            anyhow::ensure!(seen.insert(line.item_code), "An item can only appear once. Adjust its existing quantity instead.");
            let item = tx.client().query(
                "SELECT i.SellingPrice, i.isDiscontinued, CAST(COALESCE(u.AllowsFractional,0) AS bit) AS AllowsFractional FROM dbo.Items i WITH (HOLDLOCK) LEFT JOIN dbo.Units u WITH (HOLDLOCK) ON u.UnitCode=i.UnitCode WHERE i.ItemCode=@P1;", &[&line.item_code])
                .await?.into_row().await?.context("An item no longer exists. Refresh the item list.")?;
            anyhow::ensure!(!item.try_get::<bool,_>("isDiscontinued")?.unwrap_or(false), "Discontinued items cannot be added to a new Sales Order.");
            let quantity = quantity_decimal(line.quantity, item.try_get("AllowsFractional")?.unwrap_or(false))?;
            let price = money(item.try_get::<f64,_>("SellingPrice")?.context("Missing selling price")?)?;
            anyhow::ensure!(price == money(line.expected_unit_price)?, "An item's SellingPrice changed. Refresh prices and review the total before saving.");
            let amount = (quantity * price).round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero);
            total += amount;
            anyhow::ensure!(total <= Decimal::from(9_000_000_000_000i64), "The Sales Order total is outside the supported range.");
            lines.push((line.item_code, line.quantity, price.to_f64().context("Invalid unit price")?, amount.to_f64().context("Invalid line amount")?));
        }
        let order = sales_order_service::insert_sales_order(tx.client(), NewSalesOrder {
            customer_id: Some(request.customer_id), order_date: request.order_date, remarks: request.remarks,
            order_status_id: status, total: total.to_f64().context("Invalid order total")?, salesman: None,
            po_number: request.po_number.filter(|s| !s.trim().is_empty()), term_code: None, shipper_id: None,
            user: audit.actor_user_id, employee_id: None, notes: request.notes,
        }).await?;
        for (item_code, quantity, unit_price, amount) in lines {
            let detail = sales_order_detail_service::insert_sales_order_detail(tx.client(), NewSalesOrderDetail {
                sales_order_id: Some(order.id), item_code: Some(item_code), quantity, unit_price, amount: Some(amount),
                invoiced: Some(0.0), is_closed: false, s_disc1: Some(0), s_disc2: Some(0), s_disc3: Some(0),
                s_disc4: Some(0), s_disc5: Some(0), s_disc6: Some(0), s_disc7: Some(0), s_disc8: Some(0),
                s_disc9: Some(0), s_disc10: Some(0), s_disc_id: "Net".into(),
            }).await?;
            tx.record_created(audit, AuditEntity::SalesOrderDetails, detail.id).await?;
        }
        Ok(order)
    }).await;
    tx.finish(pool, result, |order| Some(order.id)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn quantity_rules_reject_fractional_pieces_invalid_numbers_and_excess_precision() {
        assert!(quantity_decimal(2.5, true).is_ok());
        assert!(quantity_decimal(2.0, false).is_ok());
        for value in [0.0, -1.0, f64::NAN, f64::INFINITY, 0.0001, 1_000_000_001.0] {
            assert!(quantity_decimal(value, true).is_err());
        }
        assert!(quantity_decimal(0.5, false).is_err());
    }
    #[test]
    fn prices_and_line_amounts_use_decimal_half_up_rounding() {
        let price = money(85.005).unwrap();
        assert_eq!(price, Decimal::from_str("85.01").unwrap());
        let amount = (quantity_decimal(1.125, true).unwrap() * money(0.1).unwrap())
            .round_dp_with_strategy(2, RoundingStrategy::MidpointAwayFromZero);
        assert_eq!(amount, Decimal::from_str("0.11").unwrap());
        assert!(money(-0.1).is_err());
    }
    #[test]
    fn request_cannot_override_status_totals_creator_or_line_price() {
        let payload = json!({"customerId":1,"orderDate":"2026-11-30","items":[{"itemCode":1,"quantity":2.5,"expectedUnitPrice":85}]});
        assert!(serde_json::from_value::<CreateSalesOrder>(payload.clone()).is_ok());
        for field in ["total", "orderStatusId", "user", "employeeId"] {
            let mut altered = payload.clone();
            altered[field] = json!(1);
            assert!(serde_json::from_value::<CreateSalesOrder>(altered).is_err());
        }
        let mut altered = payload;
        altered["items"][0]["unitPrice"] = json!(1);
        assert!(serde_json::from_value::<CreateSalesOrder>(altered).is_err());
    }
}
