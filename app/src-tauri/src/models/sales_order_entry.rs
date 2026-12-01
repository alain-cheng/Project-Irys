use chrono::NaiveDate;
use serde::Deserialize;

/// The backend determines prices, totals, status, owner and discount defaults.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateSalesOrder {
    pub customer_id: i32,
    pub order_date: NaiveDate,
    pub po_number: Option<String>,
    pub remarks: Option<String>,
    pub notes: Option<String>,
    pub items: Vec<CreateSalesOrderLine>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CreateSalesOrderLine {
    pub item_code: i32,
    pub quantity: f64,
    // Detect catalogue price changes; this value never overrides SellingPrice.
    pub expected_unit_price: f64,
}
