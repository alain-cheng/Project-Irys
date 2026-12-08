import { describe, test, expect, vi, beforeEach } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";

import Customers from "./Customers";


vi.mock("@tauri-apps/api/core", () => ({
    invoke: vi.fn(),
}))

function CustomersTestWrapper() {
    const [selectedCustomer, setSelectedCustomer] = useState(null)

    return(
        <Routes>
            <Route
                path="/"
                element={
                    <Outlet
                        context={{
                            selectedCustomer,
                            setSelectedCustomer,
                        }}
                    />
                }
            >
                <Route index element={<Customers />} />
            </Route>
        </Routes>
    )
}

function renderCustomers() {
    return render(<MemoryRouter><CustomersTestWrapper /></MemoryRouter>)
}

function displayedIds() {
    return within(screen.getByRole("table")).getAllByRole("row").slice(1)
        .map(row => Number(within(row).getAllByRole("cell")[0].textContent))
}

const customerRows = [
    { id: 10, companyName: "Acme ten", customerType: "WHOLESALE", startDate: "2026-01-05" },
    { id: 2, companyName: "Acme two", customerType: " retail ", startDate: "2026-12-01" },
    { id: 3, companyName: "Acme three", customerType: "Wholesale", startDate: "2026-01-05" },
    { id: 20, companyName: "Other account", customerType: "CONTRACTOR", startDate: "2025-01-01" },
    { id: 21, companyName: "Null type", customerType: null, startDate: "2025-01-01" },
    { id: 22, companyName: "Blank type", customerType: "", startDate: "2025-01-01" },
]

describe("Customers", () => {
    beforeEach(() => {
        vi.resetAllMocks()
        invoke.mockResolvedValue([])
    })

    test("Renders the customer table", async () => {
        render(
            <MemoryRouter>
                <CustomersTestWrapper />
            </MemoryRouter>
        )

        expect(
            screen.getByRole("table")
        ).toBeInTheDocument()

        expect(
            screen.getByRole("columnheader", { name: /company name/i })
        ).toBeInTheDocument()
        expect(await screen.findByText("No customers found.")).toBeInTheDocument()
    })

    test("Loads customers after invoking `get_all_customers` Tauri command", async () => {
        invoke.mockResolvedValue([
            {
                id: 1,
                companyName: "Test Company",
                contactName: "Jane Doe",
                contactTitle: "Manager",
                address: "123 Test Street",
                city: "Manila",
                province: "Metro Manila",
                zipCode: "0123",
                phone: "09123456789",
                fax: "",
            },
        ])

        render(
            <MemoryRouter>
                <CustomersTestWrapper />
            </MemoryRouter>
        )

        expect(invoke).toHaveBeenCalledWith("get_all_customers")

        expect(
            await screen.findByText("Test Company")
        ).toBeInTheDocument()

        expect(
            screen.getByText("Jane Doe")
        ).toBeInTheDocument()
    })

    test("Highlights table rows red when alarm is enabled", async () => {
        invoke.mockResolvedValue([
            {
                id: 1,
                companyName: "Alarmed Company",
                contactName: "Jane Doe",
                alarm: true,
            },
            {
                id: 2,
                companyName: "Normal Company",
                contactName: "John Doe",
                alarm: false,
            },
        ])

        render(
            <MemoryRouter>
                <CustomersTestWrapper />
            </MemoryRouter>
        )

        const alarmedCustomer = await screen.findByText("Alarmed Company")
        const normalCustomer = screen.getByText("Normal Company")

        const alarmedRow = alarmedCustomer.closest("tr")
        const normalRow = normalCustomer.closest("tr")

        expect(alarmedRow).toHaveClass("bg-red-200")
        expect(normalRow).not.toHaveClass("bg-red-200")
    })

    test.each([
        ["id", "asc", [2, 3, 10]],
        ["id", "desc", [10, 3, 2]],
        ["startDate", "asc", [3, 10, 2]],
        ["startDate", "desc", [2, 10, 3]],
    ])("sorts by %s in %s order without changing the source data", async (field, direction, expected) => {
        const user = userEvent.setup()
        const customers = customerRows.slice(0, 3)
        invoke.mockResolvedValue(customers)
        renderCustomers()
        await screen.findByText("Acme ten")
        expect(screen.getByRole("combobox", { name: "Sort by" })).toHaveValue("id")
        expect(screen.getByRole("combobox", { name: "Sort direction" })).toHaveValue("asc")
        expect(displayedIds()).toEqual([2, 3, 10])
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort by" }), field)
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), direction)
        expect(displayedIds()).toEqual(expected)
        expect(customers.map(customer => customer.id)).toEqual([10, 2, 3])
        expect(invoke).toHaveBeenCalledTimes(1)
    })

    test("combines search, customer type and sorting, including other or missing types", async () => {
        const user = userEvent.setup()
        invoke.mockResolvedValue(customerRows)
        renderCustomers()
        await screen.findByText("Acme ten")
        const search = screen.getByRole("searchbox", { name: "Search customers" })
        const type = screen.getByRole("combobox", { name: "Customer type" })
        await user.selectOptions(screen.getByRole("combobox", { name: "Sort direction" }), "desc")
        await user.selectOptions(type, "wholesale")
        expect(displayedIds()).toEqual([10, 3])
        await user.type(search, "three")
        expect(displayedIds()).toEqual([3])
        await user.selectOptions(type, "retail")
        expect(screen.getByText("No customers match the selected filters.")).toBeInTheDocument()
        await user.click(screen.getByRole("button", { name: "Clear customer search" }))
        expect(displayedIds()).toEqual([2])
        await user.selectOptions(type, "others")
        expect(displayedIds()).toEqual([22, 21, 20])
        await user.selectOptions(type, "all")
        expect(displayedIds()).toEqual([22, 21, 20, 10, 3, 2])
        expect(invoke).toHaveBeenCalledTimes(1)
    })

    test("allows searching before customers have loaded", async () => {
        const user = userEvent.setup()
        let finishCustomers
        invoke.mockReturnValue(new Promise(resolve => { finishCustomers = resolve }))
        renderCustomers()
        await user.type(screen.getByRole("searchbox", { name: "Search customers" }), "three")
        expect(screen.getByText("Loading customers...")).toBeInTheDocument()
        await act(async () => { finishCustomers(customerRows) })
        expect(displayedIds()).toEqual([3])
    })

})
