use crate::models::unit::Unit;
use anyhow::Context;
use deadpool_tiberius::Pool;

pub async fn get_all_units(pool: &Pool) -> anyhow::Result<Vec<Unit>> {
    let mut client = pool
        .get()
        .await
        .context("Failed to retrieve database connection")?;
    let rows = client
        .query(
            "SELECT UnitCode, UnitName, AllowsFractional FROM dbo.Units ORDER BY UnitName;",
            &[],
        )
        .await?
        .into_first_result()
        .await?;
    rows.into_iter()
        .map(|row| {
            Ok(Unit {
                unit_code: row.try_get("UnitCode")?.context("Missing UnitCode")?,
                unit_name: row
                    .try_get::<&str, _>("UnitName")?
                    .context("Missing UnitName")?
                    .to_owned(),
                allows_fractional: row
                    .try_get("AllowsFractional")?
                    .context("Missing fractional policy")?,
            })
        })
        .collect()
}
