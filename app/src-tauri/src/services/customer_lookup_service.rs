use crate::models::lookup_option::LookupOption;
use anyhow::Context;
use deadpool_tiberius::Pool;
use tiberius::Row;

fn lookup_from_row(row: Row) -> anyhow::Result<LookupOption> {
    Ok(LookupOption {
        id: row.try_get("Id")?.context("Missing lookup Id")?,
        name: row
            .try_get::<&str, _>("Name")?
            .context("Missing lookup Name")?
            .to_owned(),
    })
}

pub async fn get_employee_options(pool: &Pool) -> anyhow::Result<Vec<LookupOption>> {
    let mut client = pool
        .get()
        .await
        .context("Failed to retrieve database connection")?;
    let rows = client
        .query(
            r#"SELECT Id,
            COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(FirstName, ' ', MiddleName, ' ', LastName))), ''),
                     NULLIF(LTRIM(RTRIM(NickName)), ''), 'Unnamed employee') AS Name
           FROM dbo.Employees ORDER BY Name, Id;"#,
            &[],
        )
        .await?
        .into_first_result()
        .await?;
    rows.into_iter().map(lookup_from_row).collect()
}

pub async fn get_customer_area_options(pool: &Pool) -> anyhow::Result<Vec<LookupOption>> {
    let mut client = pool
        .get()
        .await
        .context("Failed to retrieve database connection")?;
    let rows = client.query(
        "   SELECT AreaCode AS Id, AreaName AS Name 
            FROM dbo.CustomerArea 
            ORDER BY AreaName, AreaCode;",
        &[],
    ).await?.into_first_result().await?;
    rows.into_iter().map(lookup_from_row).collect()
}
