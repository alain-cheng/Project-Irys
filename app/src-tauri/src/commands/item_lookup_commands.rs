use crate::auth::AuthSession;
use crate::models::lookup_option::LookupOption;
use crate::services::{auth_service, item_lookup_service};
use deadpool_tiberius::Pool;
use tauri::State;

#[tauri::command]
pub async fn get_item_entry_options(pool: State<'_, Pool>, session: State<'_, AuthSession>) -> Result<crate::models::item::ItemEntryOptions, String> {
    auth_service::authorize(pool.inner(), session.inner(), "items.create", None).await.map_err(|e| e.to_string())?;
    item_lookup_service::get_item_entry_options(pool.inner()).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_category_options(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
) -> Result<Vec<LookupOption>, String> {
    auth_service::authorize(pool.inner(), session.inner(), "items.view", None)
        .await
        .map_err(|e| e.to_string())?;
    item_lookup_service::get_category_options(pool.inner())
        .await
        .map_err(|e| e.to_string())
}
