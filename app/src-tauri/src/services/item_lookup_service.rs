use crate::models::lookup_option::LookupOption;
use anyhow::Context;
use deadpool_tiberius::Pool;

pub async fn get_item_entry_options(pool: &Pool) -> anyhow::Result<crate::models::item::ItemEntryOptions> {
    let units = super::unit_service::get_all_units(pool).await?;
    let categories = get_category_options(pool).await?;
    let mut client = pool.get().await.context("Failed to retrieve database connection")?;
    let rows = client.query("SELECT Id, SupplierName FROM dbo.Suppliers ORDER BY SupplierName, Id;", &[])
        .await?.into_first_result().await?;
    let suppliers = rows.into_iter().map(|row| -> anyhow::Result<LookupOption> {
        Ok(LookupOption {
            id: row.try_get("Id")?.context("Missing supplier Id")?,
            name: row.try_get::<&str,_>("SupplierName")?.context("Missing SupplierName")?.to_owned(),
        })
    }).collect::<anyhow::Result<Vec<_>>>()?;
    Ok(crate::models::item::ItemEntryOptions { units, categories, suppliers })
}

pub async fn get_category_options(pool: &Pool) -> anyhow::Result<Vec<LookupOption>> {
    let mut client = pool
        .get()
        .await
        .context("Failed to retrieve database connection")?;
    let rows = client
        .query(
            "SELECT Id, CategoryName FROM dbo.Categories ORDER BY CategoryName, Id;",
            &[],
        )
        .await?
        .into_first_result()
        .await?;
    rows.into_iter()
        .map(|row| {
            Ok(LookupOption {
                id: row.try_get("Id")?.context("Missing category Id")?,
                name: row
                    .try_get::<&str, _>("CategoryName")?
                    .context("Missing CategoryName")?
                    .to_owned(),
            })
        })
        .collect()
}
