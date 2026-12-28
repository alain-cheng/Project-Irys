use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ConfirmReservation {
    pub invoiced: f64,
    pub expected_invoiced: Option<f64>,
    pub expected_is_closed: bool,
    /// None uses the quantity-based status; Some explicitly overrides it.
    pub is_closed_override: Option<bool>,
}
