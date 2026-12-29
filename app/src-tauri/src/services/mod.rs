// 
pub mod customer_service;
#[cfg(test)]
mod customer_archive_integration;
pub mod customer_lookup_service;
pub mod item_service;
pub mod item_lookup_service;
pub mod supplier_service;
pub mod order_service;
pub mod sales_order_service;
pub mod sales_order_detail_service;
pub mod sales_order_reservation_service;
#[cfg(test)]
mod sales_order_reservation_integration;
pub mod order_status_service;
pub mod user_service;
pub mod auth_service;
pub mod audit_service;
#[cfg(test)]
mod audit_integration;
pub mod unit_service;
pub mod sales_order_entry_service;
#[cfg(test)]
mod sales_order_entry_integration;
