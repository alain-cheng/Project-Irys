use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unit {
    pub unit_code: i32,
    pub unit_name: String,
    pub allows_fractional: bool,
}
