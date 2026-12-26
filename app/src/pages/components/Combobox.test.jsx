import { useState } from "react"
import { describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Combobox from "./Combobox"

const entries = [
    { id: 0, name: "Central" },
    { id: 12, name: "North" },
    { id: 13, name: "North" },
]

function ControlledCombobox({ onChange = () => {}, ...props }) {
    const [value, setValue] = useState(null)
    return <Combobox entries={entries} label="Area" name="areaId" {...props} value={value}
        onChange={id => { setValue(id); onChange(id) }} />
}

describe("Combobox", () => {
    test("optionally displays the full label while keeping ID values and allowing changes", async () => {
        const user = userEvent.setup()
        const onChange = vi.fn()
        render(<ControlledCombobox showSelectedLabel onChange={onChange} />)
        const input = screen.getByRole("combobox", { name: "Area" })
        await user.type(input, "Cent")
        await user.click(screen.getByRole("option", { name: "Central (#0)" }))
        expect(input).toHaveValue("Central (#0)")
        await user.tab()
        expect(input).toHaveValue("Central (#0)")
        expect(onChange).toHaveBeenLastCalledWith(0)
        expect(document.querySelector('input[name="areaId"]')).toHaveValue("0")
        await user.clear(input)
        await user.type(input, "North (#13)")
        await user.tab()
        expect(input).toHaveValue("North (#13)")
        expect(onChange).toHaveBeenLastCalledWith(13)
        expect(input).toHaveAttribute("aria-invalid", "false")
        await user.click(screen.getByRole("button", { name: "Clear Area" }))
        expect(input).toHaveValue("")
        expect(onChange).toHaveBeenLastCalledWith(null)
    })

    test("searches names and IDs, supports keyboard selection of ID zero, and clears", async () => {
        const user = userEvent.setup()
        const onChange = vi.fn()
        render(<ControlledCombobox onChange={onChange} />)
        const input = screen.getByRole("combobox", { name: "Area" })
        await user.type(input, "Cent")
        expect(screen.getByRole("option", { name: "Central (#0)" })).toBeInTheDocument()
        await user.keyboard("{ArrowDown}{Enter}")
        expect(input).toHaveValue("0")
        expect(onChange).toHaveBeenLastCalledWith(0)
        expect(document.querySelector('input[name="areaId"]')).toHaveValue("0")
        await user.click(screen.getByRole("button", { name: "Clear Area" }))
        expect(onChange).toHaveBeenLastCalledWith(null)
        expect(input).toHaveValue("")
        await user.type(input, "12")
        await user.tab()
        expect(input).toHaveValue("12")
        expect(onChange).toHaveBeenLastCalledWith(12)
    })

    test("requires explicit selection for duplicate names and rejects unmatched queries", async () => {
        const user = userEvent.setup()
        const onValidityChange = vi.fn()
        render(<ControlledCombobox onValidityChange={onValidityChange} />)
        const input = screen.getByRole("combobox", { name: "Area" })
        await user.type(input, "North")
        expect(screen.getAllByRole("option")).toHaveLength(2)
        expect(onValidityChange).toHaveBeenLastCalledWith(false)
        await user.click(screen.getByRole("option", { name: "North (#13)" }))
        expect(input).toHaveValue("13")
        expect(onValidityChange).toHaveBeenLastCalledWith(true)
        await user.clear(input)
        await user.type(input, "Unknown")
        expect(screen.getByText("No matching entries.")).toBeInTheDocument()
        await user.keyboard("{Escape}")
        expect(input).toHaveAttribute("aria-expanded", "false")
        expect(input).toHaveAttribute("aria-invalid", "true")
        expect(document.querySelector('input[name="areaId"]')).toHaveValue("")
    })

    test("accepts custom object mappings and reflects externally changed values", async () => {
        const user = userEvent.setup()
        const props = {
            entries: [{ code: 7, title: "Hardware" }], label: "Category",
            getOptionId: entry => entry.code, getOptionName: entry => entry.title,
            value: null, onChange: vi.fn(),
        }
        const { rerender } = render(<Combobox {...props} />)
        const input = screen.getByRole("combobox", { name: "Category" })
        await user.type(input, "Hard")
        expect(screen.getByRole("option", { name: "Hardware (#7)" })).toBeInTheDocument()
        rerender(<Combobox {...props} value={7} />)
        expect(input).toHaveValue("7")
        rerender(<Combobox {...props} value={7} loading />)
        expect(input).toBeDisabled()
        expect(input).toHaveAttribute("aria-busy", "true")
    })
})
