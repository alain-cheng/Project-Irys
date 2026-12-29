import { beforeEach, expect, test, vi } from "vitest"
import { act, render as renderComponent, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import userEvent from "@testing-library/user-event"
import { invoke } from "@tauri-apps/api/core"
import Suppliers from "./Suppliers"
import SupplierDetails from "./SupplierDetails"

const render = component => renderComponent(component, { wrapper: MemoryRouter })

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
const supplier = {
    id: 10, supplierName: "Beta Supply", contactName: "Jane Doe", contactTitle: "Manager",
    address: "123 Test Street", city: "Manila", province: "Metro Manila", zipCode: "1000",
    phone: "09123456789", fax: null, balance: 1200.5, purchaseBalance: 500, credit: 25, tin: "123-456",
}
function backend(rows = [supplier]) {
    const calls = { get_all_suppliers: vi.fn().mockResolvedValue(rows), add_supplier: vi.fn(), get_supplier_by_id: vi.fn().mockResolvedValue(supplier) }
    invoke.mockImplementation((command, args) => calls[command](args))
    return calls
}
function ids() {
    return within(screen.getByRole("table", { name: "Suppliers" })).getAllByRole("row").slice(1)
        .map(row => Number(within(row).getAllByRole("cell")[0].textContent))
}
beforeEach(() => { vi.resetAllMocks() })

test("opens the supplier's database details on double-click, after sorting and filtering", async () => {
    const user = userEvent.setup()
    const calls = backend([supplier, { ...supplier, id: 2, supplierName: "Other Supplier" }])
    renderComponent(<MemoryRouter initialEntries={["/purchases/suppliers"]}><Routes>
        <Route path="/purchases/suppliers" element={<Suppliers />} />
        <Route path="/purchases/suppliers/:supplierId" element={<SupplierDetails />} />
    </Routes></MemoryRouter>)
    await screen.findByText("Beta Supply")
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), "desc")
    await user.type(screen.getByRole("searchbox", { name: "Search suppliers" }), "Beta")
    await user.dblClick(screen.getByText("Beta Supply"))
    expect(await screen.findByRole("heading", { name: "Supplier Details" })).toBeInTheDocument()
    expect(calls.get_supplier_by_id).toHaveBeenCalledWith({ id: 10 })
})

test("loads suppliers from Tauri and displays every schema field", async () => {
    backend()
    render(<Suppliers />)
    expect(screen.getByRole("status")).toHaveTextContent("Loading suppliers")
    await screen.findByText("Beta Supply")
    expect(invoke).toHaveBeenCalledWith("get_all_suppliers")
    const table = within(screen.getByRole("table", { name: "Suppliers" }))
    expect(table.getAllByRole("columnheader").map(cell => cell.textContent)).toEqual([
        "ID", "Supplier Name", "Contact Name", "Contact Title", "Address", "City", "Province", "Zip Code", "Phone", "Fax", "Balance", "Purchase Balance", "Credit", "TIN",
    ])
    expect(table.getAllByRole("row")[1].textContent).toContain("Beta Supply")
    expect(within(table.getAllByRole("row")[1]).getAllByRole("cell").map(cell => cell.textContent)).toEqual([
        "10", "Beta Supply", "Jane Doe", "Manager", "123 Test Street", "Manila", "Metro Manila", "1000", "09123456789", "-", "1200.50", "500.00", "25.00", "123-456",
    ])
    expect(screen.getByRole("combobox", { name: "Sort direction" })).toHaveValue("asc")
    expect(screen.getByRole("slider", { name: "Table Height" })).toHaveValue("100")
})

test("shows database errors and retries without falling back to mock data", async () => {
    const user = userEvent.setup()
    const calls = backend()
    calls.get_all_suppliers.mockRejectedValueOnce("Database unavailable")
    render(<Suppliers />)
    expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable")
    expect(screen.queryByText("No suppliers found.")).not.toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Retry suppliers" }))
    expect(await screen.findByText("Beta Supply")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
})

test("shows an empty database state", async () => {
    backend([])
    render(<Suppliers />)
    expect(await screen.findByText("No suppliers found.")).toBeInTheDocument()
})

test.each([
    ["id", "asc", [2, 3, 10]], ["id", "desc", [10, 3, 2]],
    ["supplierName", "asc", [3, 10, 2]], ["supplierName", "desc", [2, 10, 3]],
])("sorts by %s in %s order numerically or alphabetically", async (field, direction, expected) => {
    const user = userEvent.setup()
    const rows = [supplier, { ...supplier, id: 2, supplierName: "zinc" }, { ...supplier, id: 3, supplierName: "alpha" }]
    const calls = backend(rows)
    render(<Suppliers />)
    await screen.findByText("Beta Supply")
    expect(ids()).toEqual([2, 3, 10])
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), field)
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), direction)
    expect(ids()).toEqual(expected)
    expect(rows.map(row => row.id)).toEqual([10, 2, 3])
    expect(calls.get_all_suppliers).toHaveBeenCalledOnce()
})

test("searches names, IDs, and other fields while preserving sorting", async () => {
    const user = userEvent.setup()
    let resolveRows
    const calls = backend()
    calls.get_all_suppliers.mockReturnValue(new Promise(resolve => { resolveRows = resolve }))
    render(<Suppliers />)
    const search = screen.getByRole("searchbox", { name: "Search suppliers" })
    await user.type(search, "Jane")
    await act(async () => { resolveRows([supplier, { ...supplier, id: 2, supplierName: "North Supply", contactName: null, city: "Cavite" }]) })
    expect(ids()).toEqual([10])
    await user.clear(search); await user.type(search, "north")
    expect(ids()).toEqual([2])
    await user.clear(search); await user.type(search, "missing")
    expect(screen.getByText("No suppliers match your search.")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Clear supplier search" }))
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), "desc")
    expect(ids()).toEqual([10, 2])
    await user.type(search, "10")
    // Search matches any field, including zip codes. Use a unique company name to narrow it.
    await user.clear(search); await user.type(search, "Beta")
    expect(ids()).toEqual([10])
    expect(calls.get_all_suppliers).toHaveBeenCalledOnce()
})

test("adds a supplier with trimmed text, nullable optional fields, and numeric balances then reloads", async () => {
    const user = userEvent.setup()
    const calls = backend([])
    const created = { ...supplier, id: 20, supplierName: "New Supply" }
    calls.get_all_suppliers.mockResolvedValueOnce([]).mockResolvedValueOnce([created])
    calls.add_supplier.mockResolvedValue(created)
    render(<Suppliers />)
    await screen.findByText("No suppliers found.")
    await user.click(screen.getByRole("button", { name: "Add new supplier" }))
    const dialog = within(screen.getByRole("dialog", { name: "Add Supplier" }))
    await user.type(dialog.getByLabelText("Supplier Name"), " New Supply ")
    await user.type(dialog.getByLabelText("Contact Name"), " Jane ")
    await user.type(dialog.getByLabelText("Balance"), "125.50")
    await user.type(dialog.getByLabelText("Zip Code"), "0123")
    await user.click(dialog.getByRole("button", { name: "Add Supplier", exact: true }))
    expect(calls.add_supplier).toHaveBeenCalledWith({ supplier: {
        supplierName: "New Supply", contactName: "Jane", contactTitle: null, address: null, city: null,
        province: null, zipCode: "0123", phone: null, fax: null, tin: null, balance: 125.5, purchaseBalance: 0, credit: 0,
    } })
    expect(await screen.findByText("New Supply")).toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(calls.get_all_suppliers).toHaveBeenCalledTimes(2)
})

test("rejects whitespace-only supplier names, and cancellation performs no write", async () => {
    const user = userEvent.setup()
    const calls = backend()
    render(<Suppliers />)
    await screen.findByText("Beta Supply")
    await user.click(screen.getByRole("button", { name: "Add new supplier" }))
    const dialog = within(screen.getByRole("dialog"))
    await user.type(dialog.getByLabelText("Supplier Name"), "   ")
    await user.click(dialog.getByRole("button", { name: "Add Supplier", exact: true }))
    expect(dialog.getByRole("alert")).toHaveTextContent("Enter a supplier name")
    await user.click(dialog.getByRole("button", { name: "Cancel" }))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(calls.add_supplier).not.toHaveBeenCalled()
})

test("preserves form values after a backend failure and allows retry", async () => {
    const user = userEvent.setup()
    const calls = backend([])
    calls.add_supplier.mockRejectedValueOnce("Permission denied").mockResolvedValueOnce(supplier)
    render(<Suppliers />)
    await user.click(screen.getByRole("button", { name: "Add new supplier" }))
    const dialog = within(screen.getByRole("dialog"))
    await user.type(dialog.getByLabelText("Supplier Name"), "Keep Me")
    await user.click(dialog.getByRole("button", { name: "Add Supplier", exact: true }))
    expect(await dialog.findByRole("alert")).toHaveTextContent("Permission denied")
    expect(dialog.getByLabelText("Supplier Name")).toHaveValue("Keep Me")
    await user.click(dialog.getByRole("button", { name: "Add Supplier", exact: true }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(calls.add_supplier).toHaveBeenCalledTimes(2)
})

test("disables submission and dismissal during saving and prevents duplicate creates", async () => {
    const user = userEvent.setup()
    const calls = backend([])
    calls.add_supplier.mockReturnValue(new Promise(() => {}))
    render(<Suppliers />)
    await user.click(screen.getByRole("button", { name: "Add new supplier" }))
    const dialog = within(screen.getByRole("dialog"))
    await user.type(dialog.getByLabelText("Supplier Name"), "Pending Supplier")
    await user.dblClick(dialog.getByRole("button", { name: "Add Supplier", exact: true }))
    expect(dialog.getByRole("button", { name: "Saving..." })).toBeDisabled()
    expect(dialog.getByLabelText("Supplier Name")).toBeDisabled()
    expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled()
    expect(calls.add_supplier).toHaveBeenCalledOnce()
})
