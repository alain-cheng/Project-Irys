import { useState } from "react"
import { beforeEach, expect, test, vi } from "vitest"
import { act, render as renderComponent, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import userEvent from "@testing-library/user-event"
import { invoke } from "@tauri-apps/api/core"
import SalesOrderItemsTable from "./SalesOrderItemsTable"

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }))
const render = component => renderComponent(component, { wrapper: MemoryRouter })
const detail = { id: 1, itemCode: 10, quantity: 5, unitPrice: 10, amount: 50, invoiced: 0, isClosed: false, sDiscId: "Net" }
function Table() {
    const [items, setItems] = useState([detail, { ...detail, id: 2, itemCode: 20 }])
    return <SalesOrderItemsTable orderId={3} items={items} itemNames={{ 10: "Chair", 20: "Sand" }}
        onUpdated={updated => setItems(previous => previous.map(row => row.id === updated.id ? updated : row))} />
}
beforeEach(() => {
    vi.resetAllMocks()
    invoke.mockImplementation((_, { reservation }) => Promise.resolve({ ...detail, invoiced: reservation.invoiced,
        isClosed: reservation.isClosedOverride ?? reservation.invoiced === detail.quantity }))
})
async function edit(user) {
    await user.click(screen.getByRole("button", { name: "Edit reservation for Chair (#1)" }))
    return screen.getByRole("spinbutton", { name: "Invoiced quantity for Chair (#1)" })
}
test("only one row can be edited and discarding leaves values unchanged", async () => {
    const user = userEvent.setup()
    render(<Table />)
    expect(screen.getByRole("link", { name: "Chair" })).toHaveAttribute("href", "/items/10")
    const input = await edit(user)
    expect(screen.getByRole("button", { name: "Edit reservation for Sand (#2)" })).toBeDisabled()
    await user.clear(input); await user.type(input, "3")
    await user.click(screen.getByRole("button", { name: "Discard reservation changes for Chair (#1)" }))
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Edit reservation for Sand (#2)" })).toBeEnabled()
    expect(invoke).not.toHaveBeenCalled()
})
test.each([["5", "auto", null, "Closed"], ["3", "auto", null, "Open"], ["3", "closed", true, "Closed"], ["5", "open", false, "Open"]])(
    "confirms quantity %s using status %s and exits editing", async (quantity, status, override, label) => {
        const user = userEvent.setup()
        render(<Table />)
        const input = await edit(user)
        await user.clear(input); await user.type(input, quantity)
        await user.selectOptions(screen.getByRole("combobox", { name: "Reservation status for Chair (#1)" }), status)
        await user.click(screen.getByRole("button", { name: "Confirm reservation for Chair (#1)" }))
        await waitFor(() => expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument())
        expect(invoke).toHaveBeenCalledWith("confirm_sales_order_detail_reservation", {
            id: 1, reservation: { invoiced: Number(quantity), expectedInvoiced: 0, expectedIsClosed: false, isClosedOverride: override },
        })
        expect(screen.getByRole("button", { name: "Edit reservation for Chair (#1)" }).closest("tr")).toHaveTextContent(label)
    })
test("rejects invalid input and keeps entered data when the backend rejects confirmation", async () => {
    const user = userEvent.setup()
    render(<Table />)
    const input = await edit(user)
    await user.clear(input); await user.type(input, "6")
    await user.click(screen.getByRole("button", { name: "Confirm reservation for Chair (#1)" }))
    expect(invoke).not.toHaveBeenCalled()
    invoke.mockRejectedValue("Insufficient available stock")
    await user.clear(input); await user.type(input, "3")
    await user.click(screen.getByRole("button", { name: "Confirm reservation for Chair (#1)" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Insufficient available stock")
    expect(input).toHaveValue(3)
})
test("prevents duplicate saves and ignores a response after the order changes", async () => {
    const user = userEvent.setup()
    let finish
    invoke.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const onUpdated = vi.fn()
    const { rerender } = render(<SalesOrderItemsTable key={3} orderId={3} items={[detail]} itemNames={{ 10: "Chair" }} onUpdated={onUpdated} />)
    await edit(user)
    await user.dblClick(screen.getByRole("button", { name: "Confirm reservation for Chair (#1)" }))
    expect(invoke).toHaveBeenCalledOnce()
    expect(screen.getByRole("spinbutton")).toBeDisabled()
    rerender(<SalesOrderItemsTable key={4} orderId={4} items={[]} itemNames={{}} onUpdated={onUpdated} />)
    await act(async () => { finish({ ...detail, invoiced: 5, isClosed: true }) })
    expect(onUpdated).not.toHaveBeenCalled()
})
