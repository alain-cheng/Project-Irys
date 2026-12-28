## Creating Sales Orders

Use **New Sales Order** on the Sales Orders page. The standalone form selects an
existing customer, accepts an order date and optional PO number/remarks/notes, and
builds a searchable item list. Drafts stay in React memory until Save. A successful
save opens the new order's details page; a rejected save retains the entered data.

The first version uses each item's `SellingPrice` with no manual price overrides.
Customer price levels and discount rules are deferred. Prices and line amounts are
rounded half up to two decimal places using decimal arithmetic in Rust; the frontend
preview uses integer arithmetic. Existing SQL price/amount columns remain `float`.
The backend recalculates the total and rejects stale catalogue prices so the employee
can refresh prices and review the total before retrying. Discounts start at zero/Net.

`create_sales_order_with_details` requires both `sales_orders.create` and
`so_details.create`. It saves the header, all lines, and their audit entries in one
transaction using one correlation ID. It derives the creator from the backend session
and resolves the OPEN status from the database. The request cannot override status,
creator, totals, invoiced quantities, or discount fields.

New orders always start OPEN, with open lines and zero invoiced quantities. Stock is
informational: overorders are allowed, and creation does not reserve or deduct stock.
The planned transitions and reservation handling are described below. The generic
Sales Order update endpoint currently refuses status changes to prevent bypassing
the future fulfillment, invoicing, shipment, and payment workflows.

Units now have an explicit `AllowsFractional` flag. Seeded kilograms, grams, liters,
milliliters, meters, square meters, and cubic meters allow three decimal places.
Pieces, units, pairs, sets, containers, and unknown units require whole quantities;
new units default to whole quantities. Quantity must be positive and at most
1,000,000,000; each order supports 1–200 distinct items. Both UI and backend enforce
the unit policy. SalesOrderDetails `Quantity` and `Invoiced` use `decimal(18,3)` storage
and numeric JSON contracts. `Items.UnitsInStock` now uses `decimal(18,3)` to support
fractional reservations; `ReturnStocks` remains an integer.

Fresh database setup uses the updated schema and seeds. To upgrade an existing
development database **without dropping its data**, run this from `app`:

```powershell
sqlcmd -S localhost -E -C -b -i .\database\scripts\upgrade-sales-order-entry.sql
```

The upgrade is transactional and safe to rerun. It classifies measured units when
adding the flag and preserves later unit-policy choices on subsequent runs. DbSchema's
model and SQL export include the same fields. Older low-level CRUD commands remain
available; the form uses the combined creation command for its all-or-nothing save.

From `app/src-tauri`, run the opt-in database test with:

```powershell
cargo test --lib local_database_sales_order_entry_roundtrip -- --ignored
```

The test requires the upgrade and seeded roles, units, and statuses. It verifies
fractional/whole quantity rules, stock overorders, prices, OPEN defaults, correlated
audit records, and rollback when a child audit insert fails. A temporary trigger is
scoped to its test actor/item and removed afterward. Test business records are removed;
the dedicated `so_entry_test_*` user remains inactive with its audit history retained.

## Sales Order Lifecycle

- **OPEN:** The customer's request has been recorded. Creation does not reserve or
  deduct stock, and requested quantities may exceed stock on hand. Employees arrange
  and physically set aside goods for the Sales Order while it is being processed.
- **Detail CLOSED (`isClosed = 1`):** Confirm records the quantity set aside in
  `Invoiced`. Full reservations close automatically; partial reservations remain
  OPEN. An explicit override can keep a full line OPEN or close a partial line.
  CLOSED does not mean shipped; details do not have a POSTED status.
- **POSTED:** All detail lines must be CLOSED and an invoice (`Orders` record linked
  through `SalesOrderId`) must exist. Goods awaiting dispatch remain physically on
  hand and reserved for this order, unavailable to other orders.
- **Available stock:** In this implementation, `Items.UnitsInStock` represents
  unreserved available stock. Confirm deducts only the change from the detail's
  `ReservedQuantity`; reducing a reservation returns the difference to availability.
  Reconfirming the same quantity or changing only the status does not deduct again.
- **Dispatch (future):** Move reserved goods to dispatched quantities without
  deducting available stock a second time. Goods physically in the warehouse include
  available stock plus goods reserved but not yet dispatched.
- **CLOSED:** The Sales Order is complete only after shipment and full customer
  payment. Closing the order does not deduct stock again.
- **Implementation status:** The Sales Orders sub-table supports one edited row at a
  time: pencil, Invoiced quantity, status choice, Confirm, or Discard. Confirm uses a
  transaction to update the detail and item, rejects insufficient stock and stale edits,
  and audits both changes. Whole-unit and three-decimal measured-unit rules apply.
  Reservations can change only while the parent is OPEN and has no invoice. Reopening
  a detail retains its reservation; confirm zero to release it. Reserved details must
  be released before deletion or changes to their item, order, or requested quantity.
  Warehouse staff still physically set aside the goods. Posting, dispatch, payments,
  location tracking, and broader shortage workflows remain future work.
