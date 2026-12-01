import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes, useParams } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"
import CreateSalesOrder from "./CreateSalesOrder"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))

const chair = { itemCode: 1, itemName: "Chair", sellingPrice: 100, unitsInStock: 1, unitCode: 2, isDiscontinued: false }
const sand = { itemCode: 2, itemName: "Sand", sellingPrice: 10.125, unitsInStock: 0, unitCode: 16, isDiscontinued: false }
const units = [{ unitCode: 2, unitName: "Piece", allowsFractional: false }, { unitCode: 16, unitName: "Kilogram", allowsFractional: true }]

function SavedOrder() { const { id } = useParams(); return <p>Saved order {id}</p> }
function renderPage() {
    return render(<MemoryRouter initialEntries={["/orders/sales_orders/new"]}>
        <Routes><Route path="/orders/sales_orders/new" element={<CreateSalesOrder />} />
            <Route path="/orders/sales_orders/:id" element={<SavedOrder />} />
            <Route path="/orders/sales_orders" element={<p>Sales order list</p>} /></Routes>
    </MemoryRouter>)
}
async function ready() { await screen.findByRole("option", { name: "Hardware Customer (#5)" }) }
async function addItem(user, id) {
    await user.selectOptions(screen.getByLabelText("Item"), String(id))
    await user.click(screen.getByRole("button", { name: "Add item" }))
}

describe("CreateSalesOrder", () => {
    beforeEach(() => {
        vi.resetAllMocks()
        invoke.mockImplementation(command => {
            if (command === "get_all_customers") return Promise.resolve([{ id: 5, companyName: "Hardware Customer", customerCode: "HC" }])
            if (command === "get_all_items") return Promise.resolve([chair, sand, { ...chair, itemCode: 3, itemName: "Old Chair", isDiscontinued: true }])
            if (command === "get_all_units") return Promise.resolve(units)
            if (command === "create_sales_order_with_details") return Promise.resolve({ id: 2008 })
            throw new Error(`Unexpected command ${command}`)
        })
    })

    test("loads real lookups and searches customers and items", async () => {
        const user = userEvent.setup()
        renderPage(); await ready()
        expect(invoke).toHaveBeenCalledWith("get_all_units")
        expect(screen.queryByRole("option", { name: "Old Chair (#3)" })).not.toBeInTheDocument()
        await user.type(screen.getByLabelText("Search customers"), "HC")
        expect(screen.getByRole("option", { name: "Hardware Customer (#5)" })).toBeInTheDocument()
        await user.type(screen.getByLabelText("Search items"), "Sand")
        expect(screen.queryByRole("option", { name: "Chair (#1)" })).not.toBeInTheDocument()
        expect(screen.getByRole("option", { name: "Sand (#2)" })).toBeInTheDocument()
    })

    test("saves fractional measured quantities and whole chairs beyond stock in one command", async () => {
        const user = userEvent.setup()
        renderPage(); await ready()
        await user.selectOptions(screen.getByLabelText("Customer"), "5")
        await addItem(user, 1)
        await user.clear(screen.getByLabelText("Quantity for Chair"))
        await user.type(screen.getByLabelText("Quantity for Chair"), "2")
        await addItem(user, 2)
        await user.clear(screen.getByLabelText("Quantity for Sand"))
        await user.type(screen.getByLabelText("Quantity for Sand"), "2.5")
        expect(screen.getByLabelText("Order total")).toHaveTextContent("225.33")
        await user.click(screen.getByRole("button", { name: "Save Sales Order" }))
        expect(await screen.findByText("Saved order 2008")).toBeInTheDocument()
        expect(invoke).toHaveBeenCalledWith("create_sales_order_with_details", { order: {
            customerId: 5, orderDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), poNumber: null, remarks: null, notes: null,
            items: [{ itemCode: 1, quantity: 2, expectedUnitPrice: 100 }, { itemCode: 2, quantity: 2.5, expectedUnitPrice: 10.125 }],
        } })
    })

    test("rejects a half chair, missing customer, and an empty order before invoking create", async () => {
        const user = userEvent.setup()
        renderPage(); await ready()
        await user.click(screen.getByRole("button", { name: "Save Sales Order" }))
        expect(screen.getByRole("alert")).toHaveTextContent("Select an existing customer")
        await user.selectOptions(screen.getByLabelText("Customer"), "5")
        await user.click(screen.getByRole("button", { name: "Save Sales Order" }))
        expect(screen.getByRole("alert")).toHaveTextContent("Add between 1 and 200 items")
        await addItem(user, 1)
        await user.clear(screen.getByLabelText("Quantity for Chair"))
        await user.type(screen.getByLabelText("Quantity for Chair"), "0.5")
        await user.click(screen.getByRole("button", { name: "Save Sales Order" }))
        expect(screen.getByRole("alert")).toHaveTextContent("whole-number")
        expect(invoke).not.toHaveBeenCalledWith("create_sales_order_with_details", expect.anything())
    })

    test("prevents duplicate item rows and removes an item without database writes", async () => {
        const user = userEvent.setup()
        renderPage(); await ready()
        await addItem(user, 1)
        expect(screen.getByRole("option", { name: "Chair (#1)" })).toBeDisabled()
        await user.click(screen.getByRole("button", { name: "Remove Chair" }))
        expect(screen.getByText("No items added.")).toBeInTheDocument()
        await user.click(screen.getByRole("button", { name: "Discard" }))
        expect(screen.getByText("Sales order list")).toBeInTheDocument()
        expect(invoke).not.toHaveBeenCalledWith("create_sales_order_with_details", expect.anything())
    })

    test("keeps form data after failure and supports refreshing prices for retry", async () => {
        const original = invoke.getMockImplementation()
        invoke.mockImplementation((command, args) => command === "create_sales_order_with_details"
            ? Promise.reject("SellingPrice changed. Refresh prices.") : original(command, args))
        const user = userEvent.setup()
        renderPage(); await ready()
        await user.selectOptions(screen.getByLabelText("Customer"), "5")
        await addItem(user, 2)
        await user.type(screen.getByLabelText("Notes (optional)"), "Telephone request")
        await user.click(screen.getByRole("button", { name: "Save Sales Order" }))
        expect(await screen.findByRole("alert")).toHaveTextContent("SellingPrice changed")
        expect(screen.getByLabelText("Notes (optional)")).toHaveValue("Telephone request")
        await user.click(screen.getByRole("button", { name: "Refresh customers and prices" }))
        await waitFor(() => expect(screen.getByRole("button", { name: "Save Sales Order" })).toBeEnabled())
        expect(screen.getByLabelText("Quantity for Sand")).toHaveValue(1)
        expect(screen.getByLabelText("Customer")).toHaveValue("5")
    })

    test("disables save during a request and does not submit twice", async () => {
        const original = invoke.getMockImplementation()
        invoke.mockImplementation((command, args) => command === "create_sales_order_with_details"
            ? new Promise(() => {}) : original(command, args))
        const user = userEvent.setup()
        renderPage(); await ready()
        await user.selectOptions(screen.getByLabelText("Customer"), "5")
        await addItem(user, 1)
        await user.dblClick(screen.getByRole("button", { name: "Save Sales Order" }))
        expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled()
        expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled()
        expect(invoke.mock.calls.filter(([command]) => command === "create_sales_order_with_details")).toHaveLength(1)
    })

    test("shows lookup errors and allows retry", async () => {
        invoke.mockRejectedValue("Database unavailable")
        const user = userEvent.setup()
        renderPage()
        expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable")
        expect(screen.getByRole("button", { name: "Save Sales Order" })).toBeDisabled()
        await user.click(screen.getByRole("button", { name: "Refresh customers and prices" }))
        expect(invoke).toHaveBeenCalledTimes(6)
    })
})
