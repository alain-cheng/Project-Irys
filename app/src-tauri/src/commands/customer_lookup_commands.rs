use crate::auth::AuthSession;
use crate::models::lookup_option::LookupOption;
use crate::services::{auth_service, customer_lookup_service};
use deadpool_tiberius::Pool;
use tauri::State;

#[tauri::command]
pub async fn get_employee_options(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
    for_creation: Option<bool>,
) -> Result<Vec<LookupOption>, String> {
    let permission = if for_creation.unwrap_or(false) {
        "customers.create"
    } else {
        "customers.update"
    };
    auth_service::authorize(pool.inner(), session.inner(), permission, None)
        .await
        .map_err(|e| e.to_string())?;
    customer_lookup_service::get_employee_options(pool.inner())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_customer_area_options(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
    for_creation: Option<bool>,
) -> Result<Vec<LookupOption>, String> {
    let permission = if for_creation.unwrap_or(false) {
        "customers.create"
    } else {
        "customers.update"
    };
    auth_service::authorize(pool.inner(), session.inner(), permission, None)
        .await
        .map_err(|e| e.to_string())?;
    customer_lookup_service::get_customer_area_options(pool.inner())
        .await
        .map_err(|e| e.to_string())
}
