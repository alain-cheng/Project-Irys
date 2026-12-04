## Development authentication

After database setup, use **Create an account (temporary)** on the login screen.
The first registered account becomes an Administrator; later accounts become Staff.
Roles are assigned in Rust, and registration creates active accounts with no linked employee.
There are no seeded users or default passwords. Usernames are case insensitive and
use 3–64 letters, numbers, dots, underscores, or hyphens. Passwords use 12–128 characters
and are stored as salted Argon2id hashes; hashes are never returned to the frontend.

The seed defines Administrator (all permissions), Staff (view/create/update business
records, view statuses), and Viewer (view only). Existing database commands enforce
these permissions in Rust and reload activation and permissions for each request.
The current screens do not yet hide controls according to permissions.
The login session stays in Rust memory and ends on logout or application restart.

Registration is intentionally public for development and should be replaced with an
administrator-managed account creation flow before internal deployment. Role assignment,
account deactivation, and password reset screens are not implemented yet. Application
permissions do not restrict someone who independently has direct SQL Server access.

Run backend unit tests from `app/src-tauri` with `cargo test --lib`. A separate optional
SQL Server authentication test requires a freshly seeded development database with
an empty Users table:

```powershell
cargo test --lib local_database_auth_roundtrip -- --ignored
```

This test creates temporary accounts, exercises registration, login, logout, and
permission/activation changes, then deactivates its test accounts to preserve their
audit history. It does not run in CI.

## Username casing

- Registration preserves uppercase/lowercase letters. Login requires the stored casing.
- Passwords remain case sensitive and use Argon2id hashing.
- Existing usernames are not renamed. Older registrations were saved in lowercase;
  their discarded capitalization cannot be recovered automatically.

For an existing development database, run from `app`:

```powershell
sqlcmd -S localhost -E -C -b -i .\database\scripts\upgrade-case-sensitive-usernames.sql
```

This transactional, repeatable upgrade changes only the Username column collation
and rebuilds its unique constraint. It preserves account IDs, names, hashes, and roles.
The SQL export specifies `Latin1_General_100_BIN2`; use this collation for Users.Username
when maintaining or re-exporting the DbSchema model. Backend comparisons explicitly
apply it too, so login does not rely on the database's default collation.

Run the opt-in local SQL Server check from `app/src-tauri`:

```powershell
cargo test --lib local_database_case_sensitive_auth_roundtrip -- --ignored
```

It checks exact-case login, wrong-case rejection, case-distinct accounts, duplicate
rejection, password casing, and audit attribution. Test accounts are deactivated and
their audit history is retained. This database test is ignored in ordinary CI runs.
