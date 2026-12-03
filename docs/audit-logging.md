## Audit logging

Rust writes audit events directly to `dbo.AuditLogs`. This covers registration,
successful/failed/throttled login attempts, logout, session invalidation, permission
denials, and create/update/delete operations for Customers, Items, Suppliers, Orders,
SalesOrders, SalesOrderDetails, and OrderStatuses. Ordinary successful reads and page
navigation are not logged. There is no frontend audit viewer or audit-write command.

Business writes and their audit records use the same SQL connection and transaction.
If an audit insert fails, the business write rolls back. Failed writes are recorded
after rollback; missing records and identical updates produce `NO_CHANGE` events.
Backend session identity supplies the actor, and SQL Server supplies `OccurredAtUtc`.
Correlation IDs group related operations and session references group one login's
activity. Neither identifier is an authentication credential.

Snapshots contain explicitly selected database fields, not frontend payloads.
Passwords, password hashes, contact details, tax IDs, and free-text notes are excluded.
An edit affecting only omitted fields is still logged as `SUCCESS`, with reason
`REDACTED_FIELDS_CHANGED`, without recording the private contents.

Login is rejected if its successful audit event cannot be stored. Logout still clears
the session if logging fails. Rejected attempts and failures are recorded on a best
effort basis: if SQL Server itself is unavailable, a diagnostic is logged without
credentials, but no database audit row can be guaranteed. Direct SQL changes bypass
application auditing; database administrators can modify the audit table. Application
crashes do not produce a reliable logout event.

Inspect recent events directly in SQL Server:

```sql
SELECT TOP (100)
    Id, OccurredAtUtc, ActorUserId, ActorUsername, AttemptedUsername,
    Action, EntityType, EntityId, Outcome, ReasonCode,
    BeforeData, AfterData, CorrelationId, SessionReference
FROM dbo.AuditLogs
ORDER BY Id DESC;
```

Filter by `EntityType` and `EntityId` to trace a record, or by `SessionReference` to
trace activity from one login. Audit entries have no application edit/delete endpoints,
and referenced users should be deactivated rather than deleted.

Run the optional database integration test from `app/src-tauri`:

```powershell
cargo test --lib local_database_audit_roundtrip -- --ignored
```

It requires the current schema and role/status seeds, and can run with existing users.
It creates uniquely named `audit_test_*` accounts and test business records. Business
records are removed through audited services; the test accounts remain inactive and
the audit evidence is retained. Existing user and business records are not changed.