use serde::Serialize;

/// Minimal reference data for selecting an existing foreign-key record.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LookupOption {
    pub id: i32,
    pub name: String,
}
