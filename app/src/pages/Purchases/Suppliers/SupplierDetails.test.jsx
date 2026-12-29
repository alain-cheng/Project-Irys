import { act, render, screen, within } from "@testing-library/react"
import { beforeEach, expect, test, vi } from "vitest"
import userEvent from "@testing-library/user-event"
import { Link, MemoryRouter, Route, Routes } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"
import SupplierDetails from "./SupplierDetails"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
const supplier = {
    id: 10, supplierName: "Beta Supply", contactName: "Jane Doe", contactTitle: "Manager",
    address: "123 Street", city: "Manila", province: "Metro Manila", zipCode: "0123",
    phone: "09123456789", fax: null, tin: "123-456", balance: 100, purchaseBalance: 50, credit: 0,
}
let commands
beforeEach(() => {
    vi.resetAllMocks()
    commands = { get_supplier_by_id: vi.fn().mockResolvedValue(supplier), update_supplier: vi.fn(), delete_supplier_by_id: vi.fn() }
    invoke.mockImplementation((command, args) => commands[command](args))
})
function renderDetails() {
    return render(<MemoryRouter initialEntries={["/purchases/suppliers/10"]}>
        <Link to="/purchases/suppliers/20">View another supplier</Link>
        <Routes><Route path="/purchases/suppliers/:supplierId" element={<SupplierDetails />} />
            <Route path="/purchases/suppliers" element={<h1>Supplier list</h1>} /></Routes>
    </MemoryRouter>)
}
async function edit(user) {
    await user.click(await screen.findByRole("button", { name: "Edit", exact: true }))
    return screen.getByRole("textbox", { name: "Supplier Name", exact: true })
}
test("loads all supplier fields from the backend with loading feedback", async () => {
    renderDetails()
    expect(screen.getByRole("status")).toHaveTextContent("Loading supplier data")
    expect(await screen.findByText("Supplier: Beta Supply")).toBeInTheDocument()
    expect(screen.getByText("Jane Doe")).toBeInTheDocument()
    expect(screen.getByText("0123")).toBeInTheDocument()
    expect(screen.getByText("100.00")).toBeInTheDocument()
    expect(screen.getByText("0.00")).toBeInTheDocument()
    expect(commands.get_supplier_by_id).toHaveBeenCalledWith({ id: 10 })
})
test("shows missing records and supports retrying load failures", async () => {
    const user = userEvent.setup()
    commands.get_supplier_by_id.mockRejectedValueOnce("Database unavailable").mockResolvedValueOnce(null)
    renderDetails()
    expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable")
    await user.click(screen.getByRole("button", { name: "Retry supplier" }))
    expect(await screen.findByRole("heading", { name: "Supplier not found" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Edit", exact: true })).not.toBeInTheDocument()
})
test("Edit does not save, and Discard restores all fields", async () => {
    const user = userEvent.setup()
    renderDetails()
    const editButton = await screen.findByRole("button", { name: "Edit", exact: true })
    await user.click(editButton)
    const name = screen.getByRole("textbox", { name: "Supplier Name", exact: true })
    expect(screen.getByRole("button", { name: "Save", exact: true })).not.toBe(editButton)
    expect(editButton).not.toBeInTheDocument()
    expect(commands.update_supplier).not.toHaveBeenCalled()
    await user.clear(name); await user.type(name, "Discard me")
    await user.clear(screen.getByLabelText("Balance")); await user.type(screen.getByLabelText("Balance"), "999")
    await user.click(screen.getByRole("button", { name: "Discard", exact: true }))
    await edit(user)
    expect(screen.getByLabelText("Supplier Name")).toHaveValue("Beta Supply")
    expect(screen.getByLabelText("Balance")).toHaveValue(100)
    expect(commands.update_supplier).not.toHaveBeenCalled()
})
test("saves normalized fields with numeric balances and nullable optional values", async () => {
    const user = userEvent.setup()
    commands.update_supplier.mockResolvedValue({ ...supplier, supplierName: "Updated", contactName: null, credit: 25.5 })
    renderDetails()
    const name = await edit(user)
    await user.clear(name); await user.type(name, " Updated ")
    await user.clear(screen.getByLabelText("Contact Name"))
    await user.clear(screen.getByLabelText("Credit")); await user.type(screen.getByLabelText("Credit"), "25.5")
    await user.click(screen.getByRole("button", { name: "Save", exact: true }))
    expect(commands.update_supplier).toHaveBeenCalledWith({ id: 10, supplier: {
        supplierName: "Updated", contactName: null, contactTitle: "Manager", address: "123 Street", city: "Manila", province: "Metro Manila",
        zipCode: "0123", phone: "09123456789", fax: null, tin: "123-456", balance: 100, purchaseBalance: 50, credit: 25.5,
    } })
    expect(await screen.findByText("Supplier: Updated")).toBeInTheDocument()
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument()
})
test("rejects blank names and preserves edits after a failed save", async () => {
    const user = userEvent.setup()
    commands.update_supplier.mockRejectedValue("Permission denied")
    renderDetails()
    const name = await edit(user)
    await user.clear(name); await user.type(name, "   ")
    await user.click(screen.getByRole("button", { name: "Save", exact: true }))
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a supplier name")
    expect(commands.update_supplier).not.toHaveBeenCalled()
    await user.clear(name); await user.type(name, "Keep my edit")
    await user.click(screen.getByRole("button", { name: "Save", exact: true }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Permission denied")
    expect(name).toHaveValue("Keep my edit")
})
test("shows not-found when a supplier disappears during saving", async () => {
    const user = userEvent.setup()
    commands.update_supplier.mockResolvedValue(null)
    renderDetails(); await edit(user)
    await user.click(screen.getByRole("button", { name: "Save", exact: true }))
    expect(await screen.findByRole("heading", { name: "Supplier not found" })).toBeInTheDocument()
})
test("confirms deletion and navigates back only after successful deletion", async () => {
    const user = userEvent.setup()
    commands.delete_supplier_by_id.mockResolvedValue(true)
    renderDetails()
    await user.click(await screen.findByRole("button", { name: "Delete", exact: true }))
    let dialog = within(screen.getByRole("dialog", { name: "Delete Supplier #10?" }))
    expect(dialog.getByText("Beta Supply")).toBeInTheDocument()
    await user.click(dialog.getByRole("button", { name: "Cancel" }))
    expect(commands.delete_supplier_by_id).not.toHaveBeenCalled()
    await user.click(screen.getByRole("button", { name: "Delete", exact: true }))
    dialog = within(screen.getByRole("dialog"))
    await user.click(dialog.getByRole("button", { name: "Delete", exact: true }))
    expect(commands.delete_supplier_by_id).toHaveBeenCalledWith({ id: 10 })
    expect(await screen.findByRole("heading", { name: "Supplier list" })).toBeInTheDocument()
})
test.each([false, "Supplier is referenced by Items"])("retains the record when deletion returns %s", async result => {
    const user = userEvent.setup()
    if (result === false) commands.delete_supplier_by_id.mockResolvedValue(false)
    else commands.delete_supplier_by_id.mockRejectedValue(result)
    renderDetails()
    await user.click(await screen.findByRole("button", { name: "Delete", exact: true }))
    const dialog = within(screen.getByRole("dialog"))
    await user.click(dialog.getByRole("button", { name: "Delete", exact: true }))
    expect(await dialog.findByRole("alert")).toHaveTextContent(result === false ? "Supplier no longer exists" : result)
    expect(screen.getByText("Supplier: Beta Supply")).toBeInTheDocument()
})
test("prevents duplicate saves and disables fields while saving", async () => {
    const user = userEvent.setup()
    commands.update_supplier.mockReturnValue(new Promise(() => {}))
    renderDetails(); await edit(user)
    await user.dblClick(screen.getByRole("button", { name: "Save", exact: true }))
    expect(commands.update_supplier).toHaveBeenCalledOnce()
    expect(screen.getByLabelText("Supplier Name")).toBeDisabled()
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled()
})
test("ignores a save result from a previously viewed supplier", async () => {
    const user = userEvent.setup()
    let finishSave
    commands.update_supplier.mockReturnValue(new Promise(resolve => { finishSave = resolve }))
    commands.get_supplier_by_id.mockImplementation(({ id }) => Promise.resolve({ ...supplier, id, supplierName: id === 10 ? "Beta Supply" : "Other Supplier" }))
    renderDetails(); await edit(user)
    await user.click(screen.getByRole("button", { name: "Save", exact: true }))
    await user.click(screen.getByRole("link", { name: "View another supplier" }))
    await screen.findByText("Supplier: Other Supplier")
    await act(async () => { finishSave({ ...supplier, supplierName: "Stale saved supplier" }) })
    expect(screen.getByText("Supplier: Other Supplier")).toBeInTheDocument()
    expect(screen.queryByText("Supplier: Stale saved supplier")).not.toBeInTheDocument()
})

test("prevents duplicate deletes and disables dismissal during deletion", async () => {
    const user = userEvent.setup()
    commands.delete_supplier_by_id.mockReturnValue(new Promise(() => {}))
    renderDetails()
    await user.click(await screen.findByRole("button", { name: "Delete", exact: true }))
    const dialog = within(screen.getByRole("dialog"))
    await user.dblClick(dialog.getByRole("button", { name: "Delete", exact: true }))
    expect(commands.delete_supplier_by_id).toHaveBeenCalledOnce()
    expect(dialog.getByRole("button", { name: "Deleting..." })).toBeDisabled()
    expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled()
})
