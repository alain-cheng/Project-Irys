import { beforeEach, describe, expect, test, vi } from "vitest"
import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"

import CustomerDetails from "./CustomerDetails"


vi.mock("@tauri-apps/api/core", () => ({
    invoke: vi.fn(),
}))

vi.mock("../../../components/CopyButton", () => ({
    default: () => null,
}))

vi.mock("../../../components/Tooltip", () => ({
    default: () => null,
}))

vi.mock("../components/DeleteConfirmation", () => ({
    default: () => null,
}))

const mockCustomer = {
    id: 42,
    companyName: "Acme Supplies",
    contactName: "Jane Doe",
    contactTitle: "Manager",
    address: "123 Test Street",
    city: "Manila",
    province: "Metro Manila",
    zipCode: "1000",
    phone: "09123456789",
    fax: "",
    alarm: false,
    employeeId: 1,
    priceLvl: 1,
    creditLimit: 5000,
    balance: 1000,
    credit: 0,
    invBalance: 500,
    tin: "123-456-789",
    areaCode: 2,
    customerCode: "ACME01",
    customerArea: "NCR",
    customerAgent: "Agent 1",
    agentName: "John Smith",
    customerType: "Regular",
    startDate: "2026-01-01",
    smCode: "SM01",
    term: "30 Days",
    termCode: "30",
    pType: "A",
    remarks: "Test customer",
}

const employees = [{ id: 1, name: "John Smith" }, { id: 3, name: "Maria Santos" }]
const areas = [{ id: 2, name: "Metro Manila" }, { id: 5, name: "Cavite" }]

function mockBackend(updatedCustomer = mockCustomer) {
    invoke.mockImplementation(command => {
        if (command === "get_employee_options") return Promise.resolve(employees)
        if (command === "get_customer_area_options") return Promise.resolve(areas)
        return Promise.resolve(command === "update_customer" ? updatedCustomer : mockCustomer)
    })
}

function renderCustomerDetails() {
    const setSelectedCustomer = vi.fn()

    const result = render(
        <MemoryRouter initialEntries={["/orders/customers/42"]}>
            <Routes>
                <Route
                    path="/orders/customers/:customerId"
                    element={<Outlet context={{ setSelectedCustomer }} />}
                >
                    <Route index element={<CustomerDetails />} />
                </Route>
            </Routes>
        </MemoryRouter>
    )

    return { ...result, setSelectedCustomer }
}

describe("CustomerDetails", () => {
    beforeEach(() => {
        vi.resetAllMocks()
        mockBackend()
    })

    test("Renders customer details", async () => {
        const { setSelectedCustomer } = renderCustomerDetails()

        expect(await screen.findByText("Jane Doe")).toBeInTheDocument()

        expect(invoke).toHaveBeenCalledWith(
            "get_customer_by_id",
            { id: 42 }
        )

        expect(screen.getByText("Customer: Acme Supplies")).toBeInTheDocument()
        expect(screen.getByText("123 Test Street")).toBeInTheDocument()
        expect(screen.getByText("Manila")).toBeInTheDocument()
        expect(screen.getByText("5000")).toBeInTheDocument()
        expect(screen.getByText("Test customer")).toBeInTheDocument()

        expect(setSelectedCustomer).toHaveBeenCalledWith(42)
    })

    test("Allows editing customer fields and discarding changes", async () => {
        const user = userEvent.setup()

        renderCustomerDetails()

        await screen.findByText("Jane Doe")

        // Edit then discard
        await user.click(screen.getByRole("button", { name: /edit/i }))
        const companyNameInput = screen.getByRole("textbox", {
            name: "Company Name",
        })
        await user.clear(companyNameInput)
        await user.type(companyNameInput, "Updated Company")
        expect(companyNameInput).toHaveValue("Updated Company")
        await user.click(screen.getByRole("button", { name: /discard/i }))

        expect(screen.getByText("Acme Supplies")).toBeInTheDocument()

        expect(
            screen.getByRole("button", { name: /edit/i })
        ).toBeInTheDocument()
    })

    test("Saves updated customer details", async () => {
        const user = userEvent.setup()

        const updatedCustomer = {
            ...mockCustomer,
            companyName: "Updated Company",
        }

        // Load customer, then simulate a successful update
        mockBackend(updatedCustomer)

        renderCustomerDetails()

        await screen.findByText("Jane Doe")

        // Edit company name
        await user.click(screen.getByRole("button", { name: /edit/i }))
        const companyNameInput = document.querySelector(
            'input[name="companyName"]'
        )
        await user.clear(companyNameInput)
        await user.type(companyNameInput, "Updated Company")
        await user.click(screen.getByRole("button", { name: /^save$/i }))
        await waitFor(() => {
            expect(invoke).toHaveBeenCalledWith(
                "update_customer",
                {
                    id: 42,
                    customer: expect.objectContaining({
                        companyName: "Updated Company",
                    }),
                }
            )
        })

        expect(
            await screen.findByText("Customer: Updated Company")
        ).toBeInTheDocument()

        expect(
            screen.getByRole("button", { name: /edit/i })
        ).toBeInTheDocument()
    })

    test("selects employee and area by name but saves only their IDs", async () => {
        const user = userEvent.setup()
        renderCustomerDetails()
        await user.click(await screen.findByRole("button", { name: /^edit$/i }))
        const employee = screen.getByRole("combobox", { name: "Employee" })
        const area = screen.getByRole("combobox", { name: "Area Code" })
        await waitFor(() => expect(employee).toBeEnabled())
        expect(employee).toHaveValue("1")
        expect(area).toHaveValue("2")
        await user.clear(employee)
        await user.type(employee, "Maria")
        expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled()
        await user.click(screen.getByRole("option", { name: "Maria Santos (#3)" }))
        expect(employee).toHaveValue("3")
        await user.clear(area)
        await user.type(area, "Cav")
        await user.keyboard("{ArrowDown}{Enter}")
        expect(area).toHaveValue("5")
        await user.click(screen.getByRole("button", { name: /^save$/i }))
        expect(invoke).toHaveBeenCalledWith("update_customer", {
            id: 42, customer: expect.objectContaining({ employeeId: 3, areaCode: 5, customerArea: "NCR" }),
        })
    })

    test("rejects unknown references, allows null, and discards selection changes", async () => {
        const user = userEvent.setup()
        renderCustomerDetails()
        await user.click(await screen.findByRole("button", { name: /^edit$/i }))
        const employee = screen.getByRole("combobox", { name: "Employee" })
        await waitFor(() => expect(employee).toBeEnabled())
        await user.clear(employee)
        await user.type(employee, "99999")
        await user.tab()
        expect(employee).toHaveAttribute("aria-invalid", "true")
        await user.click(screen.getByRole("button", { name: /^save$/i }))
        expect(invoke.mock.calls.some(([command]) => command === "update_customer")).toBe(false)
        await user.click(screen.getByRole("button", { name: "Clear Employee" }))
        await user.click(screen.getByRole("button", { name: /^save$/i }))
        expect(invoke).toHaveBeenCalledWith("update_customer", {
            id: 42, customer: expect.objectContaining({ employeeId: null, areaCode: 2 }),
        })
        await user.click(await screen.findByRole("button", { name: /^edit$/i }))
        await user.clear(screen.getByRole("combobox", { name: "Area Code" }))
        await user.type(screen.getByRole("combobox", { name: "Area Code" }), "5")
        await user.click(screen.getByRole("button", { name: /^discard$/i }))
        await user.click(screen.getByRole("button", { name: /^edit$/i }))
        expect(screen.getByRole("combobox", { name: "Area Code" })).toHaveValue("2")
    })

    test("blocks saving until lookups load and supports retrying failed lookups", async () => {
        const user = userEvent.setup()
        const base = invoke.getMockImplementation()
        let finishEmployees
        let attempts = 0
        invoke.mockImplementation((command, args) => {
            if (command === "get_employee_options") {
                attempts += 1
                return attempts === 1 ? new Promise(resolve => { finishEmployees = resolve }) : Promise.resolve(employees)
            }
            if (command === "get_customer_area_options" && attempts === 1) return Promise.reject("Lookup unavailable")
            return base(command, args)
        })
        renderCustomerDetails()
        await screen.findByText("Jane Doe")
        expect(invoke).not.toHaveBeenCalledWith("get_employee_options")
        await user.click(screen.getByRole("button", { name: /^edit$/i }))
        expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load employee and area choices")
        expect(screen.getByRole("button", { name: /^save$/i })).toBeDisabled()
        await user.click(screen.getByRole("button", { name: "Retry choices" }))
        await waitFor(() => expect(screen.getByRole("button", { name: /^save$/i })).toBeEnabled())
        await act(async () => { finishEmployees([{ id: 999, name: "Stale employee" }]) })
        await user.click(screen.getByRole("combobox", { name: "Employee" }))
        expect(screen.getByRole("option", { name: "John Smith (#1)" })).toBeInTheDocument()
        expect(screen.queryByRole("option", { name: "Stale employee (#999)" })).not.toBeInTheDocument()
    })
})
