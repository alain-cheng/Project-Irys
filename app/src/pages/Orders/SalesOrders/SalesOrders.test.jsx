import { beforeEach, describe, expect, test, vi } from "vitest"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"

import SalesOrders from "./SalesOrders"
import SalesOrderDetails from "./SalesOrderDetails"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))

const mockSalesOrder = {
    id: 2001,
    orderDate: "2026-11-17",
    customerId: 1001,
    orderStatusId: 3,
    total: 5450,
    salesman: 2,
    poNumber: "PO-2026-001",
    termCode: 4,
    shipperId: 5,
    user: 6,
    employeeId: 7,
    remarks: "Database sales order",
    notes: "Deliver in the morning",
}

const mockStatuses = {
    0: { id: 0, statusName: "UNSPECIFIED" },
    1: { id: 1, statusName: "CLOSED" },
    2: { id: 2, statusName: "OPEN" },
    3: { id: 3, statusName: "POSTED" },
    4: { id: 4, statusName: "CANCEL" },
}

const mockDetail = {
    id: 9001,
    salesOrderId: 2001,
    itemCode: 15,
    quantity: 2,
    unitPrice: 2200,
    amount: 4400,
    invoiced: 1,
    isClosed: false,
    sDiscId: "Net",
    ...Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`sDisc${index + 1}`, 0])),
}

const mockItems = {
    15: { itemCode: 15, itemName: "Database Drill" },
    24: { itemCode: 24, itemName: "Plant Pot" },
}

const mockCustomers = [
    { id: 1001, companyName: "Acme Hardware" },
    { id: 1002, companyName: "North Supplies" },
    { id: 1003, companyName: "Acme Electrical" },
    { id: 1004, companyName: null },
]

function mockBackend(orders, detailsByOrder = {}, itemsByCode = mockItems, customers = mockCustomers) {
    invoke.mockImplementation((command, args) => {
        if (command === "get_all_sales_orders") return Promise.resolve(orders)
        if (command === "get_all_customers") return Promise.resolve(customers)
        if (command === "get_all_order_statuses") return Promise.resolve(Object.values(mockStatuses))
        if (command === "get_sales_order_by_id") return Promise.resolve(orders.find(order => order.id === args.id) ?? null)
        if (command === "get_order_status_by_id") return Promise.resolve(mockStatuses[args.id] ?? null)
        if (command === "get_sales_order_details_by_sales_order_id") {
            const details = detailsByOrder[args.salesOrderId] ?? []
            return details instanceof Error ? Promise.reject(details.message) : Promise.resolve(details)
        }
        if (command === "get_item_by_id") {
            const item = itemsByCode[args.id] ?? null
            return item instanceof Error ? Promise.reject(item.message) : Promise.resolve(item)
        }
        return Promise.reject(new Error(`Unexpected command: ${command}`))
    })
}

function renderSalesOrders() {
    return render(
        <MemoryRouter initialEntries={["/orders/sales_orders"]}>
            <Routes>
                <Route path="/orders/sales_orders" element={<SalesOrders />} />
                <Route path="/orders/sales_orders/new" element={<h1>Create sales order page</h1>} />
                <Route path="/orders/sales_orders/:salesOrderId" element={<SalesOrderDetails />} />
            </Routes>
        </MemoryRouter>
    )
}

describe("SalesOrders Main Table", () => {
    beforeEach(() => {
        vi.resetAllMocks()
    })

    test("Loads sales orders through Tauri and shows loading feedback", () => {
        invoke.mockReturnValue(new Promise(() => {}))
        renderSalesOrders()
        expect(invoke).toHaveBeenCalledWith("get_all_sales_orders")
        expect(screen.getByRole("status")).toHaveTextContent("Loading sales orders...")
    })

    test("opens the creation page using the add action button", async () => {
        const user = userEvent.setup()
        mockBackend([])
        renderSalesOrders()
        await user.click(screen.getByRole("button", { name: "Add New Sales Order", exact: true }))
        expect(await screen.findByRole("heading", { name: "Create sales order page" })).toBeInTheDocument()
    })

    test("Displays every backend column, status labels, and remaining raw lookup IDs", async () => {
        mockBackend([
            mockSalesOrder,
            {
                id: 2002, orderDate: "2026-11-16", customerId: 1002, orderStatusId: 0,
                total: 0, salesman: null, poNumber: null, termCode: null, shipperId: null,
                user: null, employeeId: null, remarks: null, notes: null,
            },
        ])
        renderSalesOrders()
        await screen.findByText("Database sales order")
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        await table.findByText("POSTED")
        await table.findByText("UNSPECIFIED")
        expect(table.getAllByRole("columnheader").map(header => header.textContent)).toEqual([
            "Order Number", "Order Date", "Customer ID", "Order Status", "Total",
            "Salesman ID", "PO Number", "Term Code", "Shipper ID", "User ID", "Employee ID",
            "Remarks", "Notes",
        ])
        const rows = table.getAllByRole("row").slice(1)
        expect(rows).toHaveLength(2)
        expect(within(rows[1]).getAllByRole("cell").map(cell => cell.textContent)).toEqual([
            "2001", "2026-11-17", "1001", "POSTED", "5450.00", "2", "PO-2026-001", "4",
            "5", "6", "7", "Database sales order", "Deliver in the morning",
        ])
        expect(within(rows[0]).getAllByRole("cell").map(cell => cell.textContent)).toEqual([
            "2002", "2026-11-16", "1002", "UNSPECIFIED", "0.00", "-", "-", "-", "-", "-", "-", "-", "-",
        ])
        const customerFilter = screen.getByRole("combobox", { name: /^Customer:?$/ })
        expect(customerFilter).toBeEnabled()
        expect(customerFilter).toHaveValue("")
        expect(invoke).toHaveBeenCalledWith("get_all_customers")
    })

    test("Loads details only after selection and clears them when the row is deselected", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder])
        renderSalesOrders()
        const cell = await screen.findByText("Database sales order")
        expect(screen.getByText("Select a sales order to view its items.")).toBeInTheDocument()
        expect(invoke.mock.calls.filter(([command]) => command === "get_sales_order_details_by_sales_order_id")).toHaveLength(0)
        await user.click(cell)
        expect(invoke).toHaveBeenCalledWith("get_sales_order_details_by_sales_order_id", { salesOrderId: 2001 })
        expect(cell.closest("tr")).toHaveClass("bg-yellow-200")
        expect(await screen.findByText("No details found for this sales order.")).toBeInTheDocument()
        await user.click(cell)
        expect(screen.getByText("Select a sales order to view its items.")).toBeInTheDocument()
        expect(cell.closest("tr")).not.toHaveClass("bg-yellow-200")
        expect(screen.queryByText("Unexpected detail navigation")).not.toBeInTheDocument()
        expect(invoke).toHaveBeenCalledWith("get_order_status_by_id", { id: 3 })
        expect(invoke).toHaveBeenCalledTimes(5)
    })

    test("Shows an empty state when the database has no sales orders", async () => {
        invoke.mockResolvedValue([])
        renderSalesOrders()
        expect(await screen.findByText("No sales orders found.")).toBeInTheDocument()
    })

    test("Displays Tauri string errors without showing an empty result", async () => {
        invoke.mockRejectedValue("Failed to retrieve database connection.")
        renderSalesOrders()
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        expect(await table.findByRole("alert")).toHaveTextContent("DB Error: Failed to retrieve database connection.")
        expect(screen.queryByText("No sales orders found.")).not.toBeInTheDocument()
    })

    test("Looks up each distinct status once, including zero, and renders label colors", async () => {
        mockBackend([
            mockSalesOrder,
            { ...mockSalesOrder, id: 2002 },
            { ...mockSalesOrder, id: 2003, orderStatusId: 2 },
            { ...mockSalesOrder, id: 2004, orderStatusId: 0 },
            { ...mockSalesOrder, id: 2005, orderStatusId: 1 },
        ])
        renderSalesOrders()
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        expect(await table.findByText("OPEN")).toHaveClass("bg-green-500")
        expect(await table.findByText("CLOSED")).toHaveClass("bg-red-500")
        expect(await table.findByText("UNSPECIFIED")).toHaveClass("bg-gray-300")
        const postedLabels = await table.findAllByText("POSTED")
        expect(postedLabels).toHaveLength(2)
        postedLabels.forEach(label => expect(label).toHaveClass("bg-yellow-200"))
        const lookups = invoke.mock.calls.filter(([command]) => command === "get_order_status_by_id")
        expect(lookups).toHaveLength(4)
        expect(lookups.map(([, args]) => args.id).sort()).toEqual([0, 1, 2, 3])
    })

    test("Shows the sales order immediately while its status lookup is pending", async () => {
        invoke.mockImplementation(command => command === "get_all_sales_orders"
            ? Promise.resolve([mockSalesOrder])
            : new Promise(() => {}))
        renderSalesOrders()
        expect(await screen.findByText("Database sales order")).toBeInTheDocument()
        expect(screen.getByText("Loading...")).toHaveClass("bg-gray-300")
        expect(screen.queryByText("Loading sales orders...")).not.toBeInTheDocument()
    })

    test("Preserves all rows when a status is missing or its lookup fails", async () => {
        invoke.mockImplementation((command, args) => {
            if (command === "get_all_customers") return Promise.resolve(mockCustomers)
            if (command === "get_all_order_statuses") return Promise.resolve(Object.values(mockStatuses))
            if (command === "get_all_sales_orders") return Promise.resolve([
                mockSalesOrder,
                { ...mockSalesOrder, id: 2002, orderStatusId: 2 },
                { ...mockSalesOrder, id: 2003, orderStatusId: 99 },
            ])
            if (args.id === 3) return Promise.reject("Status lookup failed")
            return Promise.resolve(mockStatuses[args.id] ?? null)
        })
        renderSalesOrders()
        expect(await screen.findByText("Unavailable (#3)")).toHaveClass("bg-gray-300")
        expect(await screen.findByText("Unknown (#99)")).toHaveClass("bg-gray-300")
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        expect(await table.findByText("OPEN")).toHaveClass("bg-green-500")
        expect(table.getAllByRole("row")).toHaveLength(4)
        expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })

    test("Displays Item Name first, hides both IDs, and renders Closed labels", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder], { 2001: [
            { ...mockDetail, sDisc2: null, sDisc3: 3, sDisc4: 4, sDisc5: 5, sDisc6: 6, sDisc7: 7, sDisc8: 8, sDisc9: 9, sDisc10: 10 },
            { ...mockDetail, id: 9002, itemCode: null, quantity: 1, unitPrice: 0, amount: 0, invoiced: null, isClosed: true },
        ] })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        await table.findByText("Database Drill")
        expect(await table.findByText("Open")).toHaveClass("bg-green-500")
        expect(table.getByText("Closed", { selector: "div" })).toHaveClass("bg-red-500")
        expect(table.getAllByRole("columnheader").map(header => header.textContent)).toEqual([
            "Actions", "Item Name", "Quantity", "Unit Price", "Amount", "Invoiced", "Closed",
            ...Array.from({ length: 10 }, (_, index) => `SDisc${index + 1}`), "Discount Type",
        ])
        const rows = table.getAllByRole("row").slice(1)
        expect(rows).toHaveLength(2)
        expect(within(rows[0]).getAllByRole("cell").map(cell => cell.textContent)).toEqual([
            "", "Database Drill", "2", "2200.00", "4400.00", "1", "Open", "0", "-", "3", "4", "5", "6", "7", "8", "9", "10", "Net",
        ])
        expect(within(rows[1]).getAllByRole("cell").slice(1, 6).map(cell => cell.textContent)).toEqual([
            "-", "1", "0.00", "0.00", "-",
        ])
        expect(table.queryByText("9001")).not.toBeInTheDocument()
        expect(table.queryByText("2001")).not.toBeInTheDocument()
        expect(invoke).toHaveBeenCalledWith("get_item_by_id", { id: 15 })
        expect(invoke.mock.calls.filter(([command]) => command === "get_item_by_id")).toHaveLength(1)
    })

    test("Clears old details immediately and ignores late results for a previous selection", async () => {
        const user = userEvent.setup()
        let finishFirst
        mockBackend([
            mockSalesOrder,
            { ...mockSalesOrder, id: 2002, remarks: "Second sales order" },
        ], {
            2001: new Promise(resolve => { finishFirst = resolve }),
            2002: [{ ...mockDetail, id: 9002, salesOrderId: 2002, itemCode: 24 }],
        })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        expect(screen.getByRole("status")).toHaveTextContent("Loading sales order details...")
        await user.click(screen.getByText("Second sales order"))
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        expect(await table.findByText("Plant Pot")).toBeInTheDocument()
        await act(async () => { finishFirst([mockDetail]) })
        expect(table.getByText("Plant Pot")).toBeInTheDocument()
        expect(table.queryByText("Database Drill")).not.toBeInTheDocument()
        expect(invoke).not.toHaveBeenCalledWith("get_item_by_id", { id: 15 })
        expect(invoke).toHaveBeenCalledWith("get_sales_order_details_by_sales_order_id", { salesOrderId: 2002 })
    })

    test("Does not repopulate the Sub table if an order is deselected during loading", async () => {
        const user = userEvent.setup()
        let finishDetails
        mockBackend([mockSalesOrder], { 2001: new Promise(resolve => { finishDetails = resolve }) })
        renderSalesOrders()
        const cell = await screen.findByText("Database sales order")
        await user.click(cell)
        await user.click(cell)
        await act(async () => { finishDetails([mockDetail]) })
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        expect(table.getByText("Select a sales order to view its items.")).toBeInTheDocument()
        expect(table.queryByText("15")).not.toBeInTheDocument()
    })

    test("Shows detail errors without hiding orders, then recovers on the next selection", async () => {
        const user = userEvent.setup()
        mockBackend([
            mockSalesOrder,
            { ...mockSalesOrder, id: 2002, remarks: "Second sales order" },
        ], { 2001: new Error("Details unavailable"), 2002: [mockDetail] })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        expect(await screen.findByRole("alert")).toHaveTextContent("DB Error: Details unavailable")
        expect(screen.getByText("Second sales order")).toBeInTheDocument()
        await user.click(screen.getByText("Second sales order"))
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        expect(await table.findByText("Database Drill")).toBeInTheDocument()
        expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })

    test("Looks up each distinct Item Code once and skips null codes", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder], { 2001: [
            mockDetail,
            { ...mockDetail, id: 9002 },
            { ...mockDetail, id: 9003, itemCode: 24 },
            { ...mockDetail, id: 9004, itemCode: null },
        ] })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        expect(await table.findAllByText("Database Drill")).toHaveLength(2)
        expect(await table.findByText("Plant Pot")).toBeInTheDocument()
        const lookups = invoke.mock.calls.filter(([command]) => command === "get_item_by_id")
        expect(lookups.map(([, args]) => args.id).sort()).toEqual([15, 24])
    })

    test("Keeps detail rows visible while item names are loading", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder], { 2001: [mockDetail] }, { 15: new Promise(() => {}) })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        expect(await table.findByText("Loading...")).toBeInTheDocument()
        expect(table.getByText("2200.00")).toBeInTheDocument()
        expect(table.queryByText("Loading sales order details...")).not.toBeInTheDocument()
    })

    test("Shows fallback names for missing or failed item lookups without hiding details", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder], { 2001: [
            mockDetail,
            { ...mockDetail, id: 9002, itemCode: 24 },
            { ...mockDetail, id: 9003, itemCode: 25 },
        ] }, {
            15: null,
            24: new Error("Item lookup failed"),
            25: { itemCode: 25, itemName: "Available Item" },
        })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        expect(await table.findByText("Unknown item (#15)")).toBeInTheDocument()
        expect(await table.findByText("Unavailable item (#24)")).toBeInTheDocument()
        expect(await table.findByText("Available Item")).toBeInTheDocument()
        expect(table.getAllByRole("row")).toHaveLength(4)
        expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })

    test("Ignores late item names from a previous sales order selection", async () => {
        const user = userEvent.setup()
        let finishFirstName
        mockBackend([
            mockSalesOrder,
            { ...mockSalesOrder, id: 2002, remarks: "Second sales order" },
        ], { 2001: [mockDetail], 2002: [{ ...mockDetail, salesOrderId: 2002 }] })
        const baseImplementation = invoke.getMockImplementation()
        let itemRequests = 0
        invoke.mockImplementation((command, args) => {
            if (command !== "get_item_by_id") return baseImplementation(command, args)
            itemRequests += 1
            return itemRequests === 1
                ? new Promise(resolve => { finishFirstName = resolve })
                : Promise.resolve({ itemCode: 15, itemName: "Current Item Name" })
        })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        const table = within(screen.getByRole("table", { name: "Sales order items" }))
        await table.findByText("Loading...")
        await user.click(screen.getByText("Second sales order"))
        const currentTable = within(screen.getByRole("table", { name: "Sales order items" }))
        await currentTable.findByText("Current Item Name")
        await act(async () => { finishFirstName({ itemCode: 15, itemName: "Outdated Item Name" }) })
        expect(currentTable.getByText("Current Item Name")).toBeInTheDocument()
        expect(currentTable.queryByText("Outdated Item Name")).not.toBeInTheDocument()
    })

    test.each(["none", "same", "different"])("Opens the double-clicked order when the prior selection is %s", async initialSelection => {
        const user = userEvent.setup()
        mockBackend([
            mockSalesOrder,
            { ...mockSalesOrder, id: 2002, remarks: "Second sales order" },
        ])
        renderSalesOrders()
        const target = await screen.findByText("Database sales order")
        if (initialSelection !== "none") {
            await user.click(initialSelection === "same" ? target : screen.getByText("Second sales order"))
            await screen.findByText("No details found for this sales order.")
        }

        await user.dblClick(target)

        expect(await screen.findByText("Sales Order: 2001")).toBeInTheDocument()
        expect(screen.getByRole("heading", { name: "Sales Order Details" })).toBeInTheDocument()
        expect(invoke).toHaveBeenCalledWith("get_sales_order_by_id", { id: 2001 })
        expect(screen.queryByRole("table", { name: "Sales orders", exact: true })).not.toBeInTheDocument()
    })
    test("suggests customers by partial name and filters only after an exact name is typed", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder, { ...mockSalesOrder, id: 2002, customerId: 1002, remarks: "North order" }])
        renderSalesOrders()
        await screen.findByText("Database sales order")
        const search = screen.getByRole("combobox", { name: /^Customer:?$/ })
        await user.type(search, "acme")
        expect(screen.getByRole("option", { name: "Acme Hardware (#1001)" })).toBeInTheDocument()
        expect(screen.getByRole("option", { name: "Acme Electrical (#1003)" })).toBeInTheDocument()
        expect(screen.queryByRole("option", { name: "North Supplies (#1002)" })).not.toBeInTheDocument()
        expect(screen.getByText("North order")).toBeInTheDocument()
        await user.type(search, " hardware")
        expect(screen.getByText("Database sales order")).toBeInTheDocument()
        expect(screen.queryByText("North order")).not.toBeInTheDocument()
        expect(invoke.mock.calls.filter(([command]) => command === "get_all_customers")).toHaveLength(1)
        expect(invoke.mock.calls.filter(([command]) => command === "get_all_sales_orders")).toHaveLength(1)
    })

    test("filters by exact customer ID and clearing restores all orders including unassigned ones", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder,
            { ...mockSalesOrder, id: 2002, customerId: 1002, remarks: "North order" },
            { ...mockSalesOrder, id: 2003, customerId: null, remarks: "Unassigned order" },
        ])
        renderSalesOrders()
        await screen.findByText("North order")
        await user.type(screen.getByRole("combobox", { name: /^Customer:?$/ }), "1002")
        expect(screen.getByText("North order")).toBeInTheDocument()
        expect(screen.queryByText("Database sales order")).not.toBeInTheDocument()
        expect(screen.queryByText("Unassigned order")).not.toBeInTheDocument()
        await user.click(screen.getByRole("button", { name: "Clear customer filter" }))
        expect(screen.getByText("Database sales order")).toBeInTheDocument()
        expect(screen.getByText("Unassigned order")).toBeInTheDocument()
        expect(screen.getByRole("combobox", { name: /^Customer:?$/ })).toHaveValue("")
    })

    test("accepts a clicked suggestion for a partially typed customer name", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder, { ...mockSalesOrder, id: 2002, customerId: 1002, remarks: "North order" }])
        renderSalesOrders()
        await screen.findByText("North order")
        const search = screen.getByRole("combobox", { name: /^Customer:?$/ })
        await user.type(search, "nor")
        await user.click(screen.getByRole("option", { name: "North Supplies (#1002)" }))
        expect(search).toHaveValue("North Supplies (#1002)")
        expect(search).toHaveAttribute("aria-expanded", "false")
        expect(screen.getByText("North order")).toBeInTheDocument()
        expect(screen.queryByText("Database sales order")).not.toBeInTheDocument()
        await user.click(search)
        await user.keyboard("{End}{Backspace}")
        expect(screen.getByRole("option", { name: "North Supplies (#1002)" })).toBeInTheDocument()
    })

    test("supports keyboard suggestion selection and Escape dismissal", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder, { ...mockSalesOrder, id: 2002, customerId: 1002, remarks: "North order" }])
        renderSalesOrders()
        await screen.findByText("North order")
        const search = screen.getByRole("combobox", { name: /^Customer:?$/ })
        await user.type(search, "North")
        await user.keyboard("{ArrowDown}")
        expect(search).toHaveAttribute("aria-activedescendant", screen.getByRole("option", { name: "North Supplies (#1002)" }).id)
        await user.keyboard("{Enter}")
        expect(screen.queryByText("Database sales order")).not.toBeInTheDocument()
        await user.click(search)
        expect(search).toHaveAttribute("aria-expanded", "true")
        await user.keyboard("{Escape}")
        expect(search).toHaveAttribute("aria-expanded", "false")
        expect(screen.getByText("North order")).toBeInTheDocument()
    })

    test("requires a suggestion choice when company names are duplicated", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder, { ...mockSalesOrder, id: 2002, customerId: 1002, remarks: "Second branch order" }], {}, mockItems,
            [{ id: 1001, companyName: "Same Company" }, { id: 1002, companyName: "Same Company" }])
        renderSalesOrders()
        await screen.findByText("Second branch order")
        await user.type(screen.getByRole("combobox", { name: /^Customer:?$/ }), "Same Company")
        expect(screen.getByText("Database sales order")).toBeInTheDocument()
        expect(screen.getByText("Second branch order")).toBeInTheDocument()
        await user.click(screen.getByRole("option", { name: "Same Company (#1002)" }))
        expect(screen.queryByText("Database sales order")).not.toBeInTheDocument()
        expect(screen.getByText("Second branch order")).toBeInTheDocument()
    })

    test("shows customer-specific empty orders and handles searches without customer matches", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder])
        renderSalesOrders()
        await screen.findByText("Database sales order")
        const search = screen.getByRole("combobox", { name: /^Customer:?$/ })
        await user.type(search, "1003")
        expect(screen.getByText("No sales orders found for this customer.")).toBeInTheDocument()
        await user.clear(search)
        await user.type(search, "Not a customer")
        expect(screen.getByText("No matching customers.")).toBeInTheDocument()
        expect(screen.getByText("Database sales order")).toBeInTheDocument()
        await user.clear(search)
        await user.type(search, "1004")
        expect(screen.getByRole("option", { name: "Unnamed customer (#1004)" })).toBeInTheDocument()
        expect(screen.getByText("No sales orders found for this customer.")).toBeInTheDocument()
    })

    test("clears selected order details and ignores pending results when the customer filter changes", async () => {
        const user = userEvent.setup()
        let finishDetails
        mockBackend([mockSalesOrder, { ...mockSalesOrder, id: 2002, customerId: 1002, remarks: "North order" }], {
            2001: new Promise(resolve => { finishDetails = resolve }),
        })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        expect(screen.getByRole("status")).toHaveTextContent("Loading sales order details...")
        await user.type(screen.getByRole("combobox", { name: /^Customer:?$/ }), "1002")
        expect(screen.getByText("Select a sales order to view its items.")).toBeInTheDocument()
        await act(async () => { finishDetails([mockDetail]) })
        expect(screen.queryByText("Database Drill")).not.toBeInTheDocument()
        expect(invoke).not.toHaveBeenCalledWith("get_item_by_id", { id: 15 })
        await user.dblClick(screen.getByText("North order"))
        expect(await screen.findByText("Sales Order: 2002")).toBeInTheDocument()
    })

    test("keeps all orders available when customer lookup fails and supports retrying the search", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder])
        const base = invoke.getMockImplementation()
        let attempts = 0
        invoke.mockImplementation((command, args) => {
            if (command === "get_all_customers") {
                attempts += 1
                return attempts === 1 ? Promise.reject("Customers unavailable") : Promise.resolve(mockCustomers)
            }
            return base(command, args)
        })
        renderSalesOrders()
        expect(await screen.findByText("Database sales order")).toBeInTheDocument()
        expect(screen.getByRole("alert")).toHaveTextContent("Customer search unavailable")
        expect(screen.getByRole("combobox", { name: /^Customer:?$/ })).toBeDisabled()
        await user.click(screen.getByRole("button", { name: "Retry customer search" }))
        await waitFor(() => expect(screen.getByRole("combobox", { name: /^Customer:?$/ })).toBeEnabled())
        await user.type(screen.getByRole("combobox", { name: /^Customer:?$/ }), "1001")
        expect(screen.getByText("Database sales order")).toBeInTheDocument()
        expect(screen.queryByRole("alert")).not.toBeInTheDocument()
        expect(invoke.mock.calls.filter(([command]) => command === "get_all_sales_orders")).toHaveLength(1)
    })

    test("Enter accepts an exact name even when another customer's name extends it", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder, { ...mockSalesOrder, id: 2002, customerId: 1002, remarks: "Annex order" }], {}, mockItems,
            [{ id: 1001, companyName: "Acme Hardware" }, { id: 1002, companyName: "Acme Hardware Annex" }])
        renderSalesOrders()
        await screen.findByText("Annex order")
        const search = screen.getByRole("combobox", { name: /^Customer:?$/ })
        await user.type(search, "Acme Hardware")
        expect(within(screen.getByRole("listbox", { name: "Customer suggestions" })).getAllByRole("option")).toHaveLength(2)
        await user.keyboard("{Enter}")
        expect(search).toHaveValue("Acme Hardware (#1001)")
        expect(search).toHaveAttribute("aria-expanded", "false")
        expect(screen.getByText("Database sales order")).toBeInTheDocument()
        expect(screen.queryByText("Annex order")).not.toBeInTheDocument()
    })

    test("filters every seeded status, including zero, and restores all orders", async () => {
        const user = userEvent.setup()
        mockBackend(Object.values(mockStatuses).map(status => ({
            ...mockSalesOrder, id: 2000 + status.id, orderStatusId: status.id,
        })))
        renderSalesOrders()
        const filter = screen.getByRole("combobox", { name: "Order status" })
        await waitFor(() => expect(filter).toBeEnabled())
        expect(filter).toHaveValue("")
        expect(within(filter).getAllByRole("option").map(option => option.textContent)).toEqual([
            "All", "UNSPECIFIED", "CLOSED", "OPEN", "POSTED", "CANCEL",
        ])
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        expect(table.getAllByRole("row")).toHaveLength(6)
        for (const status of Object.values(mockStatuses)) {
            await user.selectOptions(filter, String(status.id))
            expect(table.getAllByRole("row")).toHaveLength(2)
            expect(table.getByRole("cell", { name: String(2000 + status.id), exact: true })).toBeInTheDocument()
        }
        await user.selectOptions(filter, "")
        expect(table.getAllByRole("row")).toHaveLength(6)
        expect(invoke.mock.calls.filter(([command]) => command === "get_all_sales_orders")).toHaveLength(1)
    })

    test("combines status with customer and sorting and displays empty results", async () => {
        const user = userEvent.setup()
        mockBackend([
            { ...mockSalesOrder, id: 2, orderStatusId: 2 },
            { ...mockSalesOrder, id: 10, orderStatusId: 2 },
            { ...mockSalesOrder, id: 20, orderStatusId: 2, customerId: 1002 },
            { ...mockSalesOrder, id: 30, orderStatusId: 1 },
        ])
        renderSalesOrders()
        await waitFor(() => expect(screen.getByRole("combobox", { name: "Order status" })).toBeEnabled())
        await user.selectOptions(screen.getByRole("combobox", { name: "Order status" }), "2")
        await user.type(screen.getByRole("combobox", { name: /^Customer:?$/ }), "1001")
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), "desc")
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        const ids = () => table.getAllByRole("row").slice(1).map(row => within(row).getAllByRole("cell")[0].textContent)
        expect(ids()).toEqual(["10", "2"])
        await user.click(screen.getByRole("button", { name: "Clear customer filter" }))
        expect(ids()).toEqual(["20", "10", "2"])
        await user.selectOptions(screen.getByRole("combobox", { name: "Order status" }), "4")
        expect(table.getByText("No sales orders match the selected filters.")).toBeInTheDocument()
    })

    test("clears selection and ignores pending details after changing status", async () => {
        const user = userEvent.setup()
        let finishDetails
        mockBackend([mockSalesOrder], { 2001: new Promise(resolve => { finishDetails = resolve }) })
        renderSalesOrders()
        await user.click(await screen.findByText("Database sales order"))
        expect(screen.getByText("Loading sales order details...")).toBeInTheDocument()
        await user.selectOptions(screen.getByRole("combobox", { name: "Order status" }), "2")
        await act(async () => { finishDetails([mockDetail]) })
        expect(screen.getByText("Select a sales order to view its items.")).toBeInTheDocument()
        expect(screen.queryByText("Database Drill")).not.toBeInTheDocument()
        await user.selectOptions(screen.getByRole("combobox", { name: "Order status" }), "")
        expect(screen.getByText("Database sales order").closest("tr")).not.toHaveClass("bg-yellow-200")
    })

    test("keeps orders visible if the status catalog fails and allows retry", async () => {
        const user = userEvent.setup()
        mockBackend([mockSalesOrder])
        const base = invoke.getMockImplementation()
        let attempts = 0
        invoke.mockImplementation((command, args) => {
            if (command === "get_all_order_statuses" && attempts++ === 0) return Promise.reject("Statuses unavailable")
            return base(command, args)
        })
        renderSalesOrders()
        expect(await screen.findByText("Database sales order")).toBeInTheDocument()
        expect(screen.getByRole("alert")).toHaveTextContent("Status filter unavailable")
        const filter = screen.getByRole("combobox", { name: "Order status" })
        expect(filter).toBeDisabled()
        await user.click(screen.getByRole("button", { name: "Retry status filter" }))
        await waitFor(() => expect(filter).toBeEnabled())
        await user.selectOptions(filter, "3")
        expect(screen.getByText("Database sales order")).toBeInTheDocument()
        expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    })

    test.each([
        ["id", "asc", [2, 3, 10]],
        ["id", "desc", [10, 3, 2]],
        ["orderDate", "asc", [3, 10, 2]],
        ["orderDate", "desc", [2, 10, 3]],
    ])("sorts by %s in %s order with numeric IDs and deterministic date ties", async (field, direction, expected) => {
        const user = userEvent.setup()
        const orders = [
            { ...mockSalesOrder, id: 10, orderDate: "2026-01-05", remarks: "Earlier order ten" },
            { ...mockSalesOrder, id: 2, orderDate: "2026-12-01", remarks: "Latest order two" },
            { ...mockSalesOrder, id: 3, orderDate: "2026-01-05", remarks: "Earlier order three" },
        ]
        mockBackend(orders)
        renderSalesOrders()
        await screen.findByText("Latest order two")
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), field)
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), direction)
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        expect(table.getAllByRole("row").slice(1).map(row => Number(within(row).getAllByRole("cell")[0].textContent))).toEqual(expected)
        expect(orders.map(order => order.id)).toEqual([10, 2, 3])
        expect(invoke.mock.calls.filter(([command]) => command === "get_all_sales_orders")).toHaveLength(1)
    })

    test("keeps sorting when applying and clearing the customer filter", async () => {
        const user = userEvent.setup()
        mockBackend([
            { ...mockSalesOrder, id: 2, remarks: "Acme two" },
            { ...mockSalesOrder, id: 10, customerId: 1002, remarks: "North ten" },
            { ...mockSalesOrder, id: 3, remarks: "Acme three" },
        ])
        renderSalesOrders()
        await screen.findByText("Acme two")
        expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("id")
        expect(screen.getByRole("combobox", { name: "Sort direction" })).toHaveValue("desc")
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), "desc")
        await user.type(screen.getByRole("combobox", { name: /^Customer:?$/ }), "1001")
        const table = within(screen.getByRole("table", { name: "Sales orders", exact: true }))
        const ids = () => table.getAllByRole("row").slice(1).map(row => Number(within(row).getAllByRole("cell")[0].textContent))
        expect(ids()).toEqual([3, 2])
        await user.click(screen.getByRole("button", { name: "Clear customer filter" }))
        expect(ids()).toEqual([10, 3, 2])
        expect(screen.getByRole("combobox", { name: "Sort direction" })).toHaveValue("desc")
    })

    test("preserves the selected order and loaded details while changing the sort", async () => {
        const user = userEvent.setup()
        mockBackend([
            { ...mockSalesOrder, id: 2, orderDate: "2026-12-01", remarks: "Selected order" },
            { ...mockSalesOrder, id: 10, orderDate: "2026-01-05", remarks: "Other order" },
        ], { 2: [{ ...mockDetail, salesOrderId: 2 }] })
        renderSalesOrders()
        await user.click(await screen.findByText("Selected order"))
        await screen.findByText("Database Drill")
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), "orderDate")
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), "desc")
        expect(screen.getByText("Selected order").closest("tr")).toHaveClass("bg-yellow-200")
        expect(screen.getByText("Database Drill")).toBeInTheDocument()
        expect(invoke.mock.calls.filter(([command]) => command === "get_sales_order_details_by_sales_order_id")).toHaveLength(1)
        await user.dblClick(screen.getByText("Selected order"))
        expect(await screen.findByText("Sales Order: 2")).toBeInTheDocument()
    })

})
