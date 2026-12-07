import { beforeEach, describe, test, expect, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke } from "@tauri-apps/api/core";

import CustomerDataEntry from "./CustomerDataEntry";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
const employees = [{ id: 0, name: "Unassigned employee" }, { id: 7, name: "Maria Santos" }]
const areas = [{ id: 3, name: "Cavite" }, { id: 8, name: "Metro Manila" }]

describe("CustomerDataEntry", () => {
    beforeEach(() => {
        vi.resetAllMocks()
        invoke.mockImplementation(command => Promise.resolve(command === "get_employee_options" ? employees : areas))
    })

    test("Renders the customer form on open", async () => {
        render(
            <CustomerDataEntry 
                isOpen={true}
                onClose={vi.fn()}
                onSubmit={vi.fn().mockResolvedValue({ id: 1 })}
                isSaving={false}
            />
        )

        expect(
            screen.getByLabelText(/company name/i)
        ).toBeInTheDocument()

        expect(
            screen.getByLabelText(/contact name/i)
        ).toBeInTheDocument()

        expect(
            screen.getByRole("button", { name: /add customer/i })
        ).toBeInTheDocument()
        await waitFor(() => expect(screen.getByRole("button", { name: /add customer/i })).toBeEnabled())
    })

    test("Submits entered customer data", async () => {
        const user = userEvent.setup()
        const handleSubmit = vi.fn().mockResolvedValue({ id: 1 })
        
        const companyName = "Test Company"
        const contactName = "Jane Doe"

        render(
            <CustomerDataEntry 
                isOpen={true}
                onClose={vi.fn()}
                onSubmit={handleSubmit}
                isSaving={false}
            />
        )

        await user.type(
            screen.getByLabelText(/company name/i),
            companyName
        )

        await user.type(
            screen.getByLabelText(/contact name/i),
            contactName
        )

        await user.click(
            screen.getByRole("button", { name: /add customer/i })
        )

        expect(handleSubmit).toHaveBeenCalledOnce()

        expect(handleSubmit).toHaveBeenCalledWith(
            expect.objectContaining({
                companyName: companyName,
                contactName: contactName,
                employeeId: null,
                areaCode: null,
            })
        )
    })

    test("selects references by name and submits their IDs, including zero", async () => {
        const user = userEvent.setup()
        const onSubmit = vi.fn().mockResolvedValue({ id: 1 })
        render(<CustomerDataEntry isOpen onClose={vi.fn()} onSubmit={onSubmit} isSaving={false} />)
        const employee = screen.getByRole("combobox", { name: "Employee ID" })
        const area = screen.getByRole("combobox", { name: "Area Code" })
        await waitFor(() => expect(employee).toBeEnabled())
        expect(invoke).toHaveBeenCalledWith("get_employee_options", { forCreation: true })
        expect(invoke).toHaveBeenCalledWith("get_customer_area_options", { forCreation: true })
        await user.type(employee, "Unassigned")
        await user.click(screen.getByRole("option", { name: "Unassigned employee (#0)" }))
        await user.type(area, "Cav")
        await user.keyboard("{ArrowDown}{Enter}")
        expect(employee).toHaveValue("0")
        expect(area).toHaveValue("3")
        await user.click(screen.getByRole("button", { name: /add customer/i }))
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ employeeId: 0, areaCode: 3 }))
        expect(employee).toHaveValue("")
        expect(area).toHaveValue("")
    })

    test("blocks unmatched references even on form submission and accepts clearing", async () => {
        const user = userEvent.setup()
        const onSubmit = vi.fn().mockResolvedValue({ id: 1 })
        render(<CustomerDataEntry isOpen onClose={vi.fn()} onSubmit={onSubmit} isSaving={false} />)
        const employee = screen.getByRole("combobox", { name: "Employee ID" })
        await waitFor(() => expect(employee).toBeEnabled())
        await user.type(employee, "99999")
        expect(screen.getByRole("button", { name: /add customer/i })).toBeDisabled()
        fireEvent.submit(document.getElementById("customer-form"))
        expect(onSubmit).not.toHaveBeenCalled()
        await user.click(screen.getByRole("button", { name: "Clear Employee ID" }))
        await user.click(screen.getByRole("button", { name: /add customer/i }))
        expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ employeeId: null, areaCode: null }))
    })

    test("loads only while open, ignores closed requests, and retries lookup failures", async () => {
        const user = userEvent.setup()
        let finishEmployees
        invoke.mockImplementation(command => command === "get_employee_options"
            ? new Promise(resolve => { finishEmployees = resolve }) : Promise.resolve(areas))
        const props = { onClose: vi.fn(), onSubmit: vi.fn(), isSaving: false }
        const { rerender } = render(<CustomerDataEntry {...props} isOpen={false} />)
        expect(invoke).not.toHaveBeenCalled()
        rerender(<CustomerDataEntry {...props} isOpen />)
        expect(screen.getByRole("button", { name: /add customer/i })).toBeDisabled()
        await user.click(screen.getByRole("button", { name: "Cancel" }))
        expect(props.onClose).toHaveBeenCalledOnce()
        rerender(<CustomerDataEntry {...props} isOpen={false} />)
        await act(async () => { finishEmployees(employees) })
        invoke.mockRejectedValue("Lookup unavailable")
        rerender(<CustomerDataEntry {...props} isOpen />)
        expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load employee and area choices")
        expect(screen.getByRole("button", { name: /add customer/i })).toBeDisabled()
        invoke.mockImplementation(command => Promise.resolve(command === "get_employee_options" ? employees : areas))
        await user.click(screen.getByRole("button", { name: "Retry choices" }))
        await waitFor(() => expect(screen.getByRole("button", { name: /add customer/i })).toBeEnabled())
    })
})
