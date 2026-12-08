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
        add_item: vi.fn(),
        delete_item_by_id: vi.fn(),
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
        await user.type(dialog.getByLabelText("Unit Code"), "1")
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
        expect(invoke).toHaveBeenCalledTimes(2)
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
