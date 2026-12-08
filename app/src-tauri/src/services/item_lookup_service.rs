use crate::models::lookup_option::LookupOption;
use anyhow::Context;
use deadpool_tiberius::Pool;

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
