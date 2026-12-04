use crate::auth::AuthSession;
use crate::models::unit::Unit;
use crate::services::{auth_service, unit_service};
use deadpool_tiberius::Pool;
use tauri::State;

#[tauri::command]
pub async fn get_all_units(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
) -> Result<Vec<Unit>, String> {
    auth_service::authorize(pool.inner(), session.inner(), "items.view", None)
        .await
        .map_err(|e| e.to_string())?;
    unit_service::get_all_units(pool.inner())
        .await
        .map_err(|e| e.to_string())
}
