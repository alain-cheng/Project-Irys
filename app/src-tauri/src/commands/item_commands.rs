use crate::auth::AuthSession;
use crate::services::auth_service;
use deadpool_tiberius::Pool;
use tauri::State;

use crate::models::item::{Item, NewItem, UpdateItem};
use crate::services::item_service;

#[tauri::command]
pub async fn add_item(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
    item: NewItem,
) -> Result<Item, String> {
    let audit = auth_service::authorize(pool.inner(), session.inner(), "items.create", None)
        .await
        .map_err(|e| e.to_string())?;
    item_service::add_item(pool.inner(), &audit, item)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_item_by_id(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
    id: i32,
) -> Result<Option<Item>, String> {
    auth_service::authorize(pool.inner(), session.inner(), "items.view", Some(id))
        .await
        .map_err(|e| e.to_string())?;
    item_service::get_item_by_id(pool.inner(), id)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_all_items(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
) -> Result<Vec<Item>, String> {
    auth_service::authorize(pool.inner(), session.inner(), "items.view", None)
        .await
        .map_err(|e| e.to_string())?;
    item_service::get_all_items(pool.inner())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_item(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
    id: i32,
    item: UpdateItem,
) -> Result<Option<Item>, String> {
    let audit = auth_service::authorize(pool.inner(), session.inner(), "items.update", Some(id))
        .await
        .map_err(|e| e.to_string())?;
    item_service::update_item(pool.inner(), &audit, id, item)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn update_item_stock(
    pool: State<'_, Pool>, session: State<'_, AuthSession>, id: i32,
    stock: crate::models::item::UpdateItemStock,
) -> Result<Item, String> {
    let audit = auth_service::authorize(pool.inner(), session.inner(), "items.update", Some(id))
        .await.map_err(|e| e.to_string())?;
    item_service::update_item_stock(pool.inner(), &audit, id, stock).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn delete_item_by_id(
    pool: State<'_, Pool>,
    session: State<'_, AuthSession>,
    id: i32,
) -> Result<bool, String> {
    let audit = auth_service::authorize(pool.inner(), session.inner(), "items.delete", Some(id))
        .await
        .map_err(|e| e.to_string())?;
    item_service::delete_item_by_id(pool.inner(), &audit, id)
        .await
        .map_err(|e| e.to_string())
}
