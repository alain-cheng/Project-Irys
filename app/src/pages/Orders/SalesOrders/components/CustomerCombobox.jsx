import { useEffect, useId, useRef, useState } from "react"
import { Search, X } from "lucide-react"

const customerLabel = customer => `${customer.companyName?.trim() || "Unnamed customer"} (#${customer.id})`

export default function CustomerCombobox({ customers, disabled, loading, onSelect }) {
    const id = useId()
    const input = useRef(null)
    const activeOption = useRef(null)
    const [query, setQuery] = useState("")
    const [open, setOpen] = useState(false)
    const [activeIndex, setActiveIndex] = useState(-1)
    const normalized = query.trim().toLowerCase()
    const matches = customers.filter(customer => customerLabel(customer).toLowerCase().includes(normalized))
    const expanded = open && !disabled

    useEffect(() => {
        activeOption.current?.scrollIntoView?.({ block: "nearest" })
    }, [activeIndex])

    function exactCustomer(value) {
        const search = value.trim().toLowerCase()
        const byId = customers.find(customer => String(customer.id) === search)
        const byName = search ? customers.filter(customer =>
            customer.companyName?.trim().toLowerCase() === search || customerLabel(customer).toLowerCase() === search
        ) : []
        return search ? byId ?? (byName.length === 1 ? byName[0] : null) : null
    }

    function updateQuery(value) {
        setQuery(value)
        setOpen(true)
        setActiveIndex(-1)
        onSelect(exactCustomer(value)?.id ?? null)
    }

    function accept(customer) {
        setQuery(customerLabel(customer))
        setOpen(false)
        setActiveIndex(-1)
        onSelect(customer.id)
    }

    function handleKeyDown(event) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            setOpen(true)
            if (!matches.length) return
            const step = event.key === "ArrowDown" ? 1 : -1
            setActiveIndex(index => !expanded || index < 0
                ? (step === 1 ? 0 : matches.length - 1)
                : (index + step + matches.length) % matches.length)
        } else if (event.key === "Enter") {
            event.preventDefault()
            const customer = (expanded ? matches[activeIndex] : null)
                ?? exactCustomer(query) ?? (matches.length === 1 ? matches[0] : null)
            if (customer) accept(customer)
        } else if (event.key === "Escape") {
            event.preventDefault()
            setOpen(false)
            setActiveIndex(-1)
        }
    }

    return (
        <div className="flex flex-1 flex-col gap-1">
            <label htmlFor={id} className="text-xs font-semibold">Customer</label>
            <div className="relative">
                <div className="flex h-9 items-center gap-2 rounded-lg border border-border-soft bg-background px-2 focus-within:ring-2 focus-within:ring-accent-soft">
                    <Search size={20} aria-hidden="true" className="shrink-0 text-gray-500" />
                    <input
                        ref={input} id={id} type="text" role="combobox" autoComplete="off"
                        aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={expanded}
                        aria-controls={`${id}-options`} aria-describedby={`${id}-help`} aria-busy={loading}
                        aria-activedescendant={expanded && matches[activeIndex] ? `${id}-customer-${matches[activeIndex].id}` : undefined}
                        value={query} disabled={disabled}
                        placeholder={loading ? "Loading customers..." : "Search by name or ID"}
                        onChange={event => updateQuery(event.target.value)}
                        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
                        onBlur={() => { setOpen(false); setActiveIndex(-1) }} onKeyDown={handleKeyDown}
                        className="min-w-0 flex-1 bg-transparent py-2 outline-none disabled:cursor-not-allowed disabled:opacity-50 text-xs"
                    />
                    {query && <button type="button" aria-label="Clear customer filter" disabled={disabled}
                        onClick={() => { updateQuery(""); input.current?.focus() }}
                        className="cursor-pointer rounded p-1 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent-strong">
                        <X size={16} aria-hidden="true" />
                    </button>}
                </div>
                {expanded && <ul id={`${id}-options`} role="listbox" aria-label="Customer suggestions"
                    className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-lg border border-border-soft bg-background py-1 shadow-md">
                    {matches.length ? matches.map((customer, index) => (
                        <li key={customer.id} id={`${id}-customer-${customer.id}`} role="option"
                            ref={index === activeIndex ? activeOption : null} aria-selected={index === activeIndex}
                            onMouseDown={event => event.preventDefault()}
                            onMouseEnter={() => setActiveIndex(index)} onClick={() => accept(customer)}
                            className={`cursor-pointer px-3 py-2 text-sm ${index === activeIndex ? "bg-accent-soft" : "hover:bg-accent-soft"}`}>
                            {customerLabel(customer)}
                        </li>
                    )) : <li role="presentation" className="px-3 py-2 text-sm">No matching customers.</li>}
                </ul>}
            </div>
            {/* <p id={`${id}-help`} className="text-xs text-text">Type a full company name or ID, or choose a suggestion. Clear the search to show all Sales Orders.</p> */}
        </div>
    )
}
