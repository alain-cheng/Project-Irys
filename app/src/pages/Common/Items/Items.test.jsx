import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import userEvent from "@testing-library/user-event"
import { invoke } from "@tauri-apps/api/core"

import Items from "./Items"
import ItemsLayout from "./ItemsLayout"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))

const mockItem = {
    itemCode: 101,
    itemName: "Database Test Item",
    unitsInStock: 120,
    returnStocks: null,
    unitCode: 16,
    itemCommission: 0,
    termCode: null,
    itemLocationId: null,
    categoryId: 1,
    sellingPrice: 85,
    sDiscId: "Net",
    r1SPrice: 100,
    r1DiscId: "Net",
    r2Price: 95,
    r2DiscId: "Net",
    purchasePrice: 65,
    pDiscId: "Net",
    spPrice: 80,
    spDiscId: "Net",
    averageCost: 63.5,
    remarks: "Workshop supplies",
}

const mockCategories = [
    { id: 1, name: "Hardware Supplies" },
    { id: 2, name: "Electrical" },
    { id: 3, name: "Furniture" },
]

function mockBackend(items = []) {
    const commands = {
        get_all_items: vi.fn().mockResolvedValue(items),
        get_category_options: vi.fn().mockResolvedValue(mockCategories),
        get_item_entry_options: vi.fn().mockResolvedValue({
            units: [{ unitCode: 1, unitName: "Piece", allowsFractional: false }, { unitCode: 16, unitName: "Kilogram", allowsFractional: true }],
            categories: mockCategories,
            suppliers: [{ id: 7, name: "Acme Supply" }, { id: 8, name: "North Supply" }],
        }),
        add_item: vi.fn(),
        delete_item_by_id: vi.fn(),
        update_item_stock: vi.fn(),
        get_item_by_id: vi.fn(),
    }
    invoke.mockImplementation((command, args) => commands[command](args))
    return commands
}

function renderItems() {
    return render(
        <MemoryRouter initialEntries={["/items"]}>
            <Routes>
                <Route path="/items" element={<ItemsLayout />}>
                    <Route index element={<Items />} />
                </Route>
            </Routes>
        </MemoryRouter>
    )
}

function displayedIds() {
    return within(screen.getByRole("table")).getAllByRole("row").slice(1)
        .map(row => Number(within(row).getAllByRole("cell")[0].textContent))
}

describe("Items", () => {
    beforeEach(() => {
        vi.resetAllMocks()
    })

    test("opens stock editing only for a selected item and updates the table with stock-only data", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([mockItem])
        backend.update_item_stock.mockResolvedValue({ ...mockItem, unitsInStock: 125.5, returnStocks: 3 })
        renderItems()
        const action = screen.getByRole("button", { name: "Update selected item stock" })
        expect(action).toBeDisabled()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(action)
        const dialog = within(screen.getByRole("dialog", { name: "Update stock" }))
        expect(dialog.getByText("Database Test Item (#101)")).toBeInTheDocument()
        expect(dialog.getByLabelText("Stock")).toHaveValue(120)
        expect(dialog.getByLabelText("Bad Stocks")).toHaveValue(0)
        await user.clear(dialog.getByLabelText("Stock")); await user.type(dialog.getByLabelText("Stock"), "125.5")
        await user.clear(dialog.getByLabelText("Bad Stocks")); await user.type(dialog.getByLabelText("Bad Stocks"), "3")
        await user.click(dialog.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
        expect(backend.update_item_stock).toHaveBeenCalledWith({ id: 101, stock: {
            unitsInStock: 125.5, returnStocks: 3, expectedUnitsInStock: 120, expectedReturnStocks: null,
        } })
        const cells = within(screen.getByText("Database Test Item").closest("tr")).getAllByRole("cell")
        expect(cells[2]).toHaveTextContent("125.5")
        expect(cells[3]).toHaveTextContent("3")
        expect(backend.get_all_items).toHaveBeenCalledOnce()
    })

    test("canceling and invalid counts do not update stock", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([mockItem])
        renderItems()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(screen.getByRole("button", { name: "Update selected item stock" }))
        const dialog = within(screen.getByRole("dialog"))
        await user.clear(dialog.getByLabelText("Stock"))
        await user.click(dialog.getByRole("button", { name: "Save" }))
        expect(dialog.getByRole("alert")).toHaveTextContent("Enter non-negative counts")
        await user.type(dialog.getByLabelText("Stock"), "120")
        await user.clear(dialog.getByLabelText("Bad Stocks")); await user.type(dialog.getByLabelText("Bad Stocks"), "0.5")
        await user.click(dialog.getByRole("button", { name: "Save" }))
        expect(backend.update_item_stock).not.toHaveBeenCalled()
        await user.keyboard("{Escape}")
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })

    test.each([[119, "37", 156], [0.1, "0.2", 0.3]])(
        "adds received stock to %s and previews the resulting count", async (initial, received, total) => {
            const user = userEvent.setup()
            const backend = mockBackend([{ ...mockItem, unitsInStock: initial, returnStocks: 2 }])
            backend.update_item_stock.mockResolvedValue({ ...mockItem, unitsInStock: total, returnStocks: 5 })
            renderItems()
            await user.click(await screen.findByText("Database Test Item"))
            await user.click(screen.getByRole("button", { name: "Update selected item stock" }))
            const dialog = within(screen.getByRole("dialog"))
            expect(dialog.getByRole("combobox", { name: "Update mode" })).toHaveValue("set")
            await user.selectOptions(dialog.getByRole("combobox", { name: "Update mode" }), "add")
            expect(dialog.getByLabelText("Stock")).toHaveValue(0)
            expect(dialog.getByLabelText("Bad Stocks")).toHaveValue(0)
            await user.clear(dialog.getByLabelText("Stock")); await user.type(dialog.getByLabelText("Stock"), received)
            await user.clear(dialog.getByLabelText("Bad Stocks")); await user.type(dialog.getByLabelText("Bad Stocks"), "3")
            expect(dialog.getByLabelText("Resulting Stock")).toHaveTextContent(String(total))
            expect(dialog.getByLabelText("Resulting Bad Stocks")).toHaveTextContent("5")
            await user.click(dialog.getByRole("button", { name: "Save" }))
            await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
            expect(backend.update_item_stock).toHaveBeenCalledWith({ id: 101, stock: {
                unitsInStock: total, returnStocks: 5, expectedUnitsInStock: initial, expectedReturnStocks: 2,
            } })
        })

    test("switching update modes resets the inputs and prevents accidental addition of totals", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([mockItem])
        renderItems()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(screen.getByRole("button", { name: "Update selected item stock" }))
        const dialog = within(screen.getByRole("dialog"))
        const mode = dialog.getByRole("combobox", { name: "Update mode" })
        await user.selectOptions(mode, "add")
        await user.clear(dialog.getByLabelText("Stock")); await user.type(dialog.getByLabelText("Stock"), "37")
        await user.selectOptions(mode, "set")
        expect(dialog.getByLabelText("Stock")).toHaveValue(120)
        await user.selectOptions(mode, "add")
        expect(dialog.getByLabelText("Stock")).toHaveValue(0)
        expect(backend.update_item_stock).not.toHaveBeenCalled()
    })

    test("rejects additions whose resulting stock exceeds the supported limit", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([{ ...mockItem, unitsInStock: 2147483647 }])
        renderItems()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(screen.getByRole("button", { name: "Update selected item stock" }))
        const dialog = within(screen.getByRole("dialog"))
        await user.selectOptions(dialog.getByRole("combobox", { name: "Update mode" }), "add")
        await user.clear(dialog.getByLabelText("Stock")); await user.type(dialog.getByLabelText("Stock"), "1")
        await user.click(dialog.getByRole("button", { name: "Save" }))
        expect(dialog.getByRole("alert")).toHaveTextContent("resulting counts cannot exceed")
        expect(backend.update_item_stock).not.toHaveBeenCalled()
    })

    test("reloads the baseline after a conflict while retaining the received quantities", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([{ ...mockItem, unitsInStock: 119 }])
        backend.update_item_stock.mockRejectedValueOnce("Stock changed. Reload counts.")
            .mockResolvedValueOnce({ ...mockItem, unitsInStock: 137, returnStocks: 0 })
        backend.get_item_by_id.mockResolvedValue({ ...mockItem, unitsInStock: 100 })
        renderItems()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(screen.getByRole("button", { name: "Update selected item stock" }))
        const dialog = within(screen.getByRole("dialog"))
        await user.selectOptions(dialog.getByRole("combobox", { name: "Update mode" }), "add")
        await user.clear(dialog.getByLabelText("Stock")); await user.type(dialog.getByLabelText("Stock"), "37")
        await user.click(dialog.getByRole("button", { name: "Save" }))
        expect(await dialog.findByRole("alert")).toHaveTextContent("Stock changed")
        await user.click(dialog.getByRole("button", { name: "Reload" }))
        await waitFor(() => expect(dialog.getByLabelText("Resulting Stock")).toHaveTextContent("137"))
        expect(dialog.getByLabelText("Stock")).toHaveValue(37)
        await user.click(dialog.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
        expect(backend.update_item_stock).toHaveBeenLastCalledWith({ id: 101, stock: {
            unitsInStock: 137, returnStocks: 0, expectedUnitsInStock: 100, expectedReturnStocks: null,
        } })
    })

    test("retains input after a stock conflict and reloads current counts for retry", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([mockItem])
        backend.update_item_stock.mockRejectedValueOnce("Stock changed. Reload counts.").mockResolvedValueOnce({ ...mockItem, unitsInStock: 110, returnStocks: 2 })
        backend.get_item_by_id.mockResolvedValue({ ...mockItem, unitsInStock: 100, returnStocks: 2 })
        renderItems()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(screen.getByRole("button", { name: "Update selected item stock" }))
        const dialog = within(screen.getByRole("dialog"))
        await user.clear(dialog.getByLabelText("Stock")); await user.type(dialog.getByLabelText("Stock"), "110")
        await user.click(dialog.getByRole("button", { name: "Save" }))
        expect(await dialog.findByRole("alert")).toHaveTextContent("Stock changed")
        expect(dialog.getByLabelText("Stock")).toHaveValue(110)
        await user.click(dialog.getByRole("button", { name: "Reload" }))
        await waitFor(() => expect(dialog.getByLabelText("Stock")).toHaveValue(100))
        await user.clear(dialog.getByLabelText("Stock")); await user.type(dialog.getByLabelText("Stock"), "110")
        await user.click(dialog.getByRole("button", { name: "Save" }))
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
        expect(backend.update_item_stock).toHaveBeenLastCalledWith({ id: 101, stock: {
            unitsInStock: 110, returnStocks: 2, expectedUnitsInStock: 100, expectedReturnStocks: 2,
        } })
    })

    test("disables the stock dialog during saving and prevents duplicate updates", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([mockItem])
        backend.update_item_stock.mockReturnValue(new Promise(() => {}))
        renderItems()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(screen.getByRole("button", { name: "Update selected item stock" }))
        await user.dblClick(screen.getByRole("button", { name: "Save" }))
        expect(screen.getByRole("button", { name: "Working..." })).toBeDisabled()
        expect(screen.getByLabelText("Stock")).toBeDisabled()
        expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled()
        expect(backend.update_item_stock).toHaveBeenCalledOnce()
    })

    test("Shows a loading state while the backend request is pending", () => {
        invoke.mockReturnValue(new Promise(() => {}))
        renderItems()
        expect(invoke).toHaveBeenCalledWith("get_all_items")
        expect(screen.getByRole("status")).toHaveTextContent("Loading items...")
    })

    test("Renders database fields", async () => {
        mockBackend([mockItem])
        renderItems()
        const row = (await screen.findByText("Database Test Item")).closest("tr")
        expect(within(row).getAllByRole("cell").map(cell => cell.textContent)).toEqual([
            "101", "Database Test Item", "120", "-", "16", "0", "-", "-", "1",
            "85.00", "Net", "100.00", "Net", "95.00", "Net", "65.00", "Net",
            "80.00", "Net", "63.50", "Workshop supplies",
        ])
        expect(screen.queryByRole("status")).not.toBeInTheDocument()
    })

    test("Shows an empty state when there are no items", async () => {
        mockBackend([])
        renderItems()
        expect(await screen.findByText("No items found.")).toBeInTheDocument()
    })

    test("Displays errors returned by Tauri", async () => {
        mockBackend().get_all_items.mockRejectedValue("Failed to retrieve database connection.")
        renderItems()
        expect(await screen.findByRole("alert")).toHaveTextContent(
            "DB Error: Failed to retrieve database connection."
        )
        expect(screen.queryByText("No items found.")).not.toBeInTheDocument()
    })

    test("Searches names, IDs, and remarks without another backend request", async () => {
        const user = userEvent.setup()
        mockBackend([mockItem, { ...mockItem, itemCode: 102, itemName: "Garden Hose", remarks: null }])
        renderItems()
        await screen.findByText("Garden Hose")
        const search = screen.getByRole("searchbox", { name: "Search items" })

        await user.type(search, "  WORKSHOP  ")
        expect(screen.getByText("Database Test Item")).toBeInTheDocument()
        expect(screen.queryByText("Garden Hose")).not.toBeInTheDocument()
        await user.clear(search)
        await user.type(search, "102")
        expect(screen.getByText("Garden Hose")).toBeInTheDocument()
        expect(screen.queryByText("Database Test Item")).not.toBeInTheDocument()
        await user.clear(search)
        await user.type(search, "missing item")
        expect(screen.getByText("No items match your search.")).toBeInTheDocument()
        await user.clear(search)
        expect(screen.getByText("Database Test Item")).toBeInTheDocument()
        expect(screen.getByText("Garden Hose")).toBeInTheDocument()
        expect(invoke).toHaveBeenCalledTimes(2)
    })

    test("Adds an item with numeric values and nullable IDs, then reloads the table", async () => {
        const user = userEvent.setup()
        const createdItem = { ...mockItem, itemName: "New Drill" }
        const backend = mockBackend([])
        backend.get_all_items.mockResolvedValueOnce([]).mockResolvedValueOnce([createdItem])
        backend.add_item.mockResolvedValue(createdItem)
        renderItems()
        await screen.findByText("No items found.")
        await user.click(screen.getByRole("button", { name: "Add new item" }))
        const dialog = within(screen.getByRole("dialog", { name: "Add Item" }))
        await user.type(dialog.getByLabelText("Item Name"), " New Drill ")
        await user.type(dialog.getByLabelText("In Stock"), "12")
        await user.type(dialog.getByRole("combobox", { name: "Unit", exact: true }), "Piece")
        await user.click(dialog.getByRole("option", { name: "Piece (#1)" }))
        await user.type(dialog.getByLabelText("Wholesale Price"), "125.50")
        await user.type(dialog.getByLabelText("Remarks"), " New stock ")
        await user.click(dialog.getByRole("button", { name: "Add Item" }))

        expect(invoke).toHaveBeenCalledWith("add_item", {
            item: expect.objectContaining({
                itemName: "New Drill", unitsInStock: 12, returnStocks: 0,
                unitCode: 1, categoryId: null, supplierId: null,
                sellingPrice: 125.5, basePrice: 125.5,
                r1Price: 0, r1SPrice: 0, pUnitPrice: 0, purchasePrice: 0,
                retailPrice: 0, photoFile: null, remarks: "New stock",
            }),
        })
        const payload = invoke.mock.calls.find(([command]) => command === "add_item")[1].item
        expect(payload).not.toHaveProperty("sDisc1")
        expect(payload).not.toHaveProperty("sDiscId")
        expect(await screen.findByText("New Drill")).toBeInTheDocument()
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(invoke.mock.calls.filter(([command]) => command === "get_all_items")).toHaveLength(2)
    })

    test("Keeps entered values and shows the backend error when adding fails", async () => {
        const user = userEvent.setup()
        mockBackend([mockItem]).add_item.mockRejectedValue("Supplier does not exist")
        renderItems()
        await screen.findByText("Database Test Item")
        await user.click(screen.getByRole("button", { name: "Add new item" }))
        const dialog = within(screen.getByRole("dialog", { name: "Add Item" }))
        await user.type(dialog.getByLabelText("Item Name"), "New Drill")
        await user.click(dialog.getByRole("button", { name: "Add Item" }))
        expect(await dialog.findByRole("alert")).toHaveTextContent("Supplier does not exist")
        expect(dialog.getByLabelText("Item Name")).toHaveValue("New Drill")
        expect(dialog.getByRole("button", { name: "Add Item" })).toBeEnabled()
        expect(screen.getByText("Database Test Item")).toBeInTheDocument()
    })

    test("selects item references by name and sends only their IDs", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([])
        backend.add_item.mockResolvedValue({ ...mockItem, itemName: "New Cable" })
        renderItems()
        await screen.findByText("No items found.")
        expect(backend.get_item_entry_options).not.toHaveBeenCalled()
        await user.click(screen.getByRole("button", { name: "Add new item" }))
        const dialog = within(screen.getByRole("dialog", { name: "Add Item" }))
        const unit = dialog.getByRole("combobox", { name: "Unit", exact: true })
        await waitFor(() => expect(unit).toBeEnabled())
        await user.type(dialog.getByLabelText("Item Name"), "New Cable")
        await user.type(unit, "Kilo")
        await user.keyboard("{ArrowDown}{Enter}")
        expect(unit).toHaveValue("Kilogram (#16)")
        const category = dialog.getByRole("combobox", { name: "Category", exact: true })
        await user.type(category, "Electrical")
        await user.tab()
        expect(category).toHaveValue("Electrical (#2)")
        const supplier = dialog.getByRole("combobox", { name: "Supplier", exact: true })
        await user.type(supplier, "Acme")
        expect(dialog.getByRole("button", { name: "Add Item", exact: true })).toBeDisabled()
        await user.click(dialog.getByRole("option", { name: "Acme Supply (#7)" }))
        expect(supplier).toHaveValue("Acme Supply (#7)")
        await user.type(dialog.getByLabelText("In Stock"), "2.5")
        await user.click(dialog.getByRole("button", { name: "Add Item", exact: true }))
        expect(backend.add_item).toHaveBeenCalledWith({ item: expect.objectContaining({
            unitCode: 16, categoryId: 2, supplierId: 7, unitsInStock: 2.5,
        }) })
    })

    test("rejects invalid reference queries and permits clearing optional selections", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([])
        backend.add_item.mockResolvedValue(mockItem)
        renderItems()
        await screen.findByText("No items found.")
        await user.click(screen.getByRole("button", { name: "Add new item" }))
        const dialog = within(screen.getByRole("dialog", { name: "Add Item" }))
        const supplier = dialog.getByRole("combobox", { name: "Supplier", exact: true })
        await waitFor(() => expect(supplier).toBeEnabled())
        await user.type(dialog.getByLabelText("Item Name"), "New Item")
        await user.type(supplier, "99999")
        expect(dialog.getByRole("button", { name: "Add Item", exact: true })).toBeDisabled()
        expect(backend.add_item).not.toHaveBeenCalled()
        await user.click(dialog.getByRole("button", { name: "Clear Supplier" }))
        await user.click(dialog.getByRole("button", { name: "Add Item", exact: true }))
        expect(backend.add_item).toHaveBeenCalledWith({ item: expect.objectContaining({
            supplierId: null, unitCode: null, categoryId: null,
        }) })
    })

    test("blocks creation while choices load and retries failed lookups without losing form data", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([])
        const options = backend.get_item_entry_options.getMockImplementation()
        let failLookup
        backend.get_item_entry_options.mockReturnValueOnce(new Promise((_, reject) => { failLookup = reject }))
        renderItems()
        await screen.findByText("No items found.")
        await user.click(screen.getByRole("button", { name: "Add new item" }))
        const dialog = within(screen.getByRole("dialog", { name: "Add Item" }))
        expect(dialog.getByRole("button", { name: "Add Item", exact: true })).toBeDisabled()
        await user.type(dialog.getByLabelText("Item Name"), "Keep Me")
        failLookup("Lookups unavailable")
        expect(await dialog.findByRole("alert")).toHaveTextContent("Unable to load item choices")
        backend.get_item_entry_options.mockImplementation(options)
        await user.click(dialog.getByRole("button", { name: "Retry choices" }))
        await waitFor(() => expect(dialog.getByRole("button", { name: "Add Item", exact: true })).toBeEnabled())
        expect(dialog.getByLabelText("Item Name")).toHaveValue("Keep Me")
    })

    test("Rejects whitespace-only item names without submitting", async () => {
        const user = userEvent.setup()
        mockBackend([])
        renderItems()
        await screen.findByText("No items found.")
        await user.click(screen.getByRole("button", { name: "Add new item" }))
        const dialog = within(screen.getByRole("dialog", { name: "Add Item" }))
        await user.type(dialog.getByLabelText("Item Name"), "   ")
        await user.click(dialog.getByRole("button", { name: "Add Item" }))
        expect(dialog.getByRole("alert")).toHaveTextContent("Enter an item name.")
        expect(invoke).toHaveBeenCalledTimes(3)
    })

    test("Disables the form while a new item is being saved", async () => {
        const user = userEvent.setup()
        mockBackend([]).add_item.mockReturnValue(new Promise(() => {}))
        renderItems()
        await screen.findByText("No items found.")
        await user.click(screen.getByRole("button", { name: "Add new item" }))
        const dialog = within(screen.getByRole("dialog", { name: "Add Item" }))
        await user.type(dialog.getByLabelText("Item Name"), "New Drill")
        await user.click(dialog.getByRole("button", { name: "Add Item" }))
        expect(dialog.getByRole("button", { name: "Saving..." })).toBeDisabled()
        expect(dialog.getByLabelText("Item Name")).toBeDisabled()
        expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled()
    })

    test("Requires confirmation, deletes the selected item, reloads, and clears selection", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([mockItem])
        backend.get_all_items.mockResolvedValueOnce([mockItem]).mockResolvedValueOnce([])
        backend.delete_item_by_id.mockResolvedValue(true)
        renderItems()
        const rowLabel = await screen.findByText("Database Test Item")
        const deleteButton = screen.getByRole("button", { name: "Delete selected item" })
        expect(deleteButton).toBeDisabled()
        await user.click(rowLabel)
        expect(rowLabel.closest("tr")).toHaveClass("bg-yellow-200")
        await user.click(deleteButton)
        let dialog = within(screen.getByRole("dialog", { name: "Delete Item #101?" }))
        expect(dialog.getByText("Database Test Item")).toBeInTheDocument()
        await user.click(dialog.getByRole("button", { name: "Cancel" }))
        expect(invoke).toHaveBeenCalledTimes(2)

        await user.click(deleteButton)
        dialog = within(screen.getByRole("dialog"))
        await user.click(dialog.getByRole("button", { name: "Delete", exact: true }))
        expect(invoke).toHaveBeenCalledWith("delete_item_by_id", { id: 101 })
        expect(await screen.findByText("No items found.")).toBeInTheDocument()
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
        expect(deleteButton).toBeDisabled()
    })

    test.each([
        [false, "Item #101 was not found."],
        ["error", "Item is referenced by an order"],
    ])("Keeps the row and confirmation open when deletion returns %s", async (result, message) => {
        const user = userEvent.setup()
        const backend = mockBackend([mockItem])
        if (result === false) backend.delete_item_by_id.mockResolvedValue(false)
        else backend.delete_item_by_id.mockRejectedValue(message)
        renderItems()
        await user.click(await screen.findByText("Database Test Item"))
        await user.click(screen.getByRole("button", { name: "Delete selected item" }))
        const dialog = within(screen.getByRole("dialog"))
        await user.click(dialog.getByRole("button", { name: "Delete", exact: true }))
        expect(await dialog.findByRole("alert")).toHaveTextContent(message)
        expect(dialog.getByRole("button", { name: "Delete", exact: true })).toBeEnabled()
        expect(within(screen.getByRole("table")).getByText("Database Test Item")).toBeInTheDocument()
        expect(invoke.mock.calls.filter(([command]) => command === "get_all_items")).toHaveLength(1)
    })

    test.each([
        ["itemCode", "asc", [2, 3, 10]],
        ["itemCode", "desc", [10, 3, 2]],
        ["itemName", "asc", [3, 10, 2]],
        ["itemName", "desc", [2, 10, 3]],
        ["unitsInStock", "asc", [3, 10, 2]],
        ["unitsInStock", "desc", [2, 10, 3]],
        ["returnStocks", "asc", [3, 10, 2]],
        ["returnStocks", "desc", [2, 10, 3]],
    ])("sorts %s in %s order without mutating the loaded data", async (field, direction, expected) => {
        const user = userEvent.setup()
        const items = [
            { ...mockItem, itemCode: 10, itemName: "Beta", unitsInStock: 2, returnStocks: null },
            { ...mockItem, itemCode: 2, itemName: "Zinc", unitsInStock: 15, returnStocks: 3 },
            { ...mockItem, itemCode: 3, itemName: "alpha", unitsInStock: 2, returnStocks: 0 },
        ]
        const backend = mockBackend(items)
        renderItems()
        await screen.findByText("Beta")
        expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("itemCode")
        expect(screen.getByRole("combobox", { name: "Sort direction" })).toHaveValue("asc")
        expect(displayedIds()).toEqual([2, 3, 10])
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), field)
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), direction)
        expect(displayedIds()).toEqual(expected)
        expect(items.map(item => item.itemCode)).toEqual([10, 2, 3])
        expect(backend.get_all_items).toHaveBeenCalledOnce()
    })

    test("combines named category filtering with search and sorting, including empty categories", async () => {
        const user = userEvent.setup()
        const backend = mockBackend([
            { ...mockItem, itemCode: 2, itemName: "Hardware drill" },
            { ...mockItem, itemCode: 10, itemName: "Hardware hammer" },
            { ...mockItem, itemCode: 20, itemName: "Electrical drill", categoryId: 2 },
            { ...mockItem, itemCode: 30, itemName: "Uncategorized drill", categoryId: null },
        ])
        renderItems()
        await screen.findByText("Hardware drill")
        const category = screen.getByRole("combobox", { name: "Category" })
        await waitFor(() => expect(category).toBeEnabled())
        expect(category).toHaveValue("")
        expect(within(category).getAllByRole("option").map(option => option.textContent)).toEqual([
            "All categories", "Hardware Supplies (#1)", "Electrical (#2)", "Furniture (#3)",
        ])
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), "desc")
        await user.selectOptions(category, "1")
        expect(displayedIds()).toEqual([10, 2])
        await user.type(screen.getByRole("searchbox", { name: "Search items" }), "drill")
        expect(displayedIds()).toEqual([2])
        await user.selectOptions(category, "2")
        expect(displayedIds()).toEqual([20])
        await user.selectOptions(category, "3")
        expect(screen.getByText("No items match the selected filters.")).toBeInTheDocument()
        await user.selectOptions(category, "")
        expect(displayedIds()).toEqual([30, 20, 2])
        await user.click(screen.getByRole("button", { name: "Clear item search" }))
        expect(displayedIds()).toEqual([30, 20, 10, 2])
        expect(backend.get_all_items).toHaveBeenCalledOnce()
        expect(backend.get_category_options).toHaveBeenCalledOnce()
    })

    test("keeps items usable while categories load or fail and supports retry", async () => {
        const user = userEvent.setup()
        let failCategories
        const backend = mockBackend([mockItem])
        backend.get_category_options.mockReturnValueOnce(new Promise((_, reject) => { failCategories = reject }))
        renderItems()
        expect(await screen.findByText("Database Test Item")).toBeInTheDocument()
        const category = screen.getByRole("combobox", { name: "Category" })
        expect(category).toBeDisabled()
        await user.type(screen.getByRole("searchbox", { name: "Search items" }), "Workshop")
        failCategories("Categories unavailable")
        expect(await screen.findByRole("alert")).toHaveTextContent("Category filter unavailable")
        await user.click(screen.getByRole("button", { name: "Retry categories" }))
        await waitFor(() => expect(category).toBeEnabled())
        await user.selectOptions(category, "1")
        expect(screen.getByText("Database Test Item")).toBeInTheDocument()
        expect(screen.queryByRole("alert")).not.toBeInTheDocument()
        expect(backend.get_all_items).toHaveBeenCalledOnce()
    })
})
