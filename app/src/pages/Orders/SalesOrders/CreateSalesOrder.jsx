import { useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"
import { Plus, Trash2 } from "lucide-react"
import { formatCents, lineAmountCents, localToday, priceCents, quantityError } from "./utils/salesOrderEntryUtils"

const inputClass = "rounded-lg border border-border-soft bg-background px-3 py-2 outline-none focus:border-accent-strong focus:ring-2 focus:ring-accent-soft disabled:opacity-60"
const buttonClass = "cursor-pointer rounded-lg border border-border-soft px-3 py-2 hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-50"

export default function CreateSalesOrder() {
    const navigate = useNavigate()

    const [lookups, setLookups] = useState({ customers: [], items: [], units: [] })
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState("")
    const [refreshKey, setRefreshKey] = useState(0)
    const [customerQuery, setCustomerQuery] = useState("")
    const [itemQuery, setItemQuery] = useState("")
    const [selectedItem, setSelectedItem] = useState("")
    const [customerId, setCustomerId] = useState("")
    const [orderDate, setOrderDate] = useState(localToday)
    const [poNumber, setPoNumber] = useState("")
    const [remarks, setRemarks] = useState("")
    const [notes, setNotes] = useState("")
    const [lines, setLines] = useState([])
    const [error, setError] = useState("")
    const [saving, setSaving] = useState(false)

    // loads selection list of customers
    useEffect(() => {
        let active = true
        Promise.all([invoke("get_all_customers"), invoke("get_all_items"), invoke("get_all_units")])
            .then(([customers, items, units]) => {
                if (active) setLookups({ customers, items, units })
            })
            .catch(error => { if (active) setLoadError(String(error)) })
            .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [refreshKey])

    const itemMap = new Map(lookups.items.map(item => [item.itemCode, item]))
    const unitMap = new Map(lookups.units.map(unit => [unit.unitCode, unit]))
    const customerName = customer => customer.companyName || customer.contactName || `Customer #${customer.id}`
    const customers = lookups.customers.filter(customer => `${customer.id} ${customer.customerCode ?? ""} ${customerName(customer)}`.toLowerCase().includes(customerQuery.trim().toLowerCase()))
    const availableItems = lookups.items.filter(item => !item.isDiscontinued && `${item.itemCode} ${item.itemName}`.toLowerCase().includes(itemQuery.trim().toLowerCase()))
    const rowAmounts = lines.map(line => lineAmountCents(itemMap.get(line.itemCode)?.sellingPrice, line.quantity))
    const total = rowAmounts.every(amount => amount !== null) ? rowAmounts.reduce((sum, amount) => sum + amount, 0n) : null
    const selectedCustomer = customerId ? lookups.customers.find(customer => customer.id === Number(customerId)) : undefined

    function refresh() {
        setLoading(true)
        setLoadError("")
        setError("")
        setSelectedItem("")
        setRefreshKey(key => key + 1)
    }

    function addItem() {
        const id = Number(selectedItem)
        if (!itemMap.has(id) || lines.some(line => line.itemCode === id)) return
        setLines(previous => [...previous, { itemCode: id, quantity: "1" }])
        setSelectedItem("")
        setError("")
    }

    async function handleSave(event) {
        event.preventDefault()

        if (saving || loading || loadError) 
            return

        setError("")

        if (!selectedCustomer) 
            return setError("Select an existing customer.")

        if (!orderDate || !/^\d{4}-\d{2}-\d{2}$/.test(orderDate)) 
            return setError("Enter a valid order date.")

        if (!lines.length || lines.length > 200) 
            return setError("Add between 1 and 200 items to the order.")

        for (const line of lines) {
            const item = itemMap.get(line.itemCode)

            if (!item || item.isDiscontinued) 
                return setError("An item is unavailable. Remove it or refresh the item list.")

            const invalid = quantityError(line.quantity, unitMap.get(item.unitCode)?.allowsFractional ?? false)

            if (invalid) 
                return setError(`${item.itemName}: ${invalid}`)

            if (priceCents(item.sellingPrice) === null) 
                return setError(`${item.itemName} has an invalid SellingPrice.`)
        }

        if (total === null || total > 900_000_000_000_000n) 
            return setError("The order total is outside the supported range.")

        setSaving(true)

        try {
            const created = await invoke("create_sales_order_with_details", 
                { order: 
                    {
                        customerId: Number(customerId), orderDate, poNumber: poNumber.trim() || null,
                        remarks: remarks.trim() || null, notes: notes.trim() || null,
                        items: lines.map(line => ({ 
                            itemCode: line.itemCode, 
                            quantity: Number(line.quantity), 
                            expectedUnitPrice: itemMap.get(line.itemCode).sellingPrice 
                        })),
                    }
                })
            navigate(`/orders/sales_orders/${created.id}`, { replace: true })
        } catch (error) {
            setError(String(error))
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className="flex flex-col gap-4 pb-5 text-text">
            <h1>New Sales Order</h1>
            
            <p>Record the customer's request and requested items. The order number is assigned on save; new orders are OPEN.</p>

            {loading && <p role="status">Loading customers, items, and units...</p>}

            {loadError && <p role="alert" className="text-red-700">Unable to load order options: {loadError}</p>}

            {error && <p role="alert" className="text-red-700">{error}</p>}

            <div>
                <button type="button" onClick={refresh} disabled={loading || saving} className={buttonClass}>
                    Refresh customers and prices
                </button>
            </div>

            <form noValidate onSubmit={handleSave}>
                <fieldset disabled={loading || saving || Boolean(loadError)} className="flex flex-col gap-5 rounded-lg border border-border-soft bg-background p-4 shadow-xs">
                    
                    <legend className="px-2 font-semibold text-accent-strong">Order information</legend>

                    <div className="flex flex-col gap-2">
                        <label htmlFor="customer-search" className="font-semibold">Search customers</label>
                        <input id="customer-search" type="search" value={customerQuery} onChange={event => setCustomerQuery(event.target.value)} className={inputClass} placeholder="Name, customer code, or ID" />
                        <label htmlFor="customer-id" className="font-semibold">Customer</label>
                        <select id="customer-id" required value={customerId} onChange={event => setCustomerId(event.target.value)} className={inputClass}>
                            <option value="">Select a customer</option>
                            {selectedCustomer && !customers.some(customer => customer.id === selectedCustomer.id) && <option value={selectedCustomer.id}>{customerName(selectedCustomer)} (#{selectedCustomer.id})</option>}
                            {customers.map(customer => <option key={customer.id} value={customer.id}>{customerName(customer)} (#{customer.id})</option>)}
                        </select>
                        {!loading && !lookups.customers.length && <p>No customers available. Create a customer before recording their order.</p>}
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                        <div className="flex flex-col gap-2">
                            <label htmlFor="order-date" className="font-semibold">Order date</label>
                            <input id="order-date" type="date" required value={orderDate}
                                onChange={event => setOrderDate(event.target.value)} className={inputClass} />
                        </div>
                        <div className="flex flex-col gap-2">
                            <label htmlFor="po-number" className="font-semibold">Customer PO number (optional)</label>
                            <input id="po-number" maxLength={100} value={poNumber}
                                onChange={event => setPoNumber(event.target.value)} className={inputClass} />
                        </div>
                    </div>

                    <section className="flex flex-col gap-3" aria-labelledby="requested-items-heading">
                        <h3 id="requested-items-heading" className="text-accent-strong">Requested items</h3>
                        <p className="text-sm">Stock is shown for reference. Quantities above stock are allowed. Whole units require integers; measured units allow up to three decimal places.</p>
                        <div className="flex flex-col gap-2">
                            <label htmlFor="item-search" className="font-semibold">Search items</label>
                            <input id="item-search" type="search" value={itemQuery} onChange={event => { setItemQuery(event.target.value); setSelectedItem("") }} className={inputClass} placeholder="Item name or code" />
                            <label htmlFor="item-picker" className="font-semibold">Item</label>
                            <div className="flex gap-2">
                                <select id="item-picker" value={selectedItem} onChange={event => setSelectedItem(event.target.value)} className={`${inputClass} min-w-0 flex-1`}>
                                    <option value="">Select an item</option>
                                    {availableItems.map(item => <option key={item.itemCode} value={item.itemCode} disabled={lines.some(line => line.itemCode === item.itemCode)}>{item.itemName} (#{item.itemCode})</option>)}
                                </select>
                                <button type="button" onClick={addItem}
                                    disabled={!selectedItem || lines.length >= 200 || lines.some(line => line.itemCode === Number(selectedItem))}
                                    className={`${buttonClass} flex items-center gap-1`}>
                                    <Plus size={16} aria-hidden="true" />Add item
                                </button>
                            </div>
                        </div>

                        <div className="overflow-x-auto rounded-lg border border-border-soft">
                            <table aria-label="Requested items" className="min-w-full">
                                <thead><tr><th>Item Code</th><th>Item Name</th><th>Unit</th><th>Stock</th><th>Quantity</th><th>Unit Price</th><th>Amount</th><th>Remove</th></tr></thead>
                                <tbody>
                                    {!lines.length && <tr><td colSpan={8}>No items added.</td></tr>}
                                    {lines.map((line, index) => {
                                        const item = itemMap.get(line.itemCode)
                                        const unit = unitMap.get(item?.unitCode)
                                        const invalid = quantityError(line.quantity, unit?.allowsFractional ?? false)
                                        return (
                                            <tr key={line.itemCode} className={index % 2 === 0 ? "bg-background" : "bg-background-light"}>
                                                <td>{line.itemCode}</td>
                                                <td>{item?.itemName ?? "Unavailable item"}</td>
                                                <td>{unit?.unitName ?? "Unspecified (whole)"}</td>
                                                <td>{item?.unitsInStock ?? "—"}</td>
                                                <td>
                                                    <input
                                                        aria-label={`Quantity for ${item?.itemName ?? line.itemCode}`}
                                                        aria-invalid={Boolean(invalid)}
                                                        type="number" required
                                                        min={unit?.allowsFractional ? "0.001" : "1"}
                                                        max="1000000000"
                                                        step={unit?.allowsFractional ? "0.001" : "1"}
                                                        value={line.quantity}
                                                        onChange={event => setLines(previous => previous.map(row =>
                                                            row.itemCode === line.itemCode ? { ...row, quantity: event.target.value } : row
                                                        ))}
                                                        className={`${inputClass} w-32`}
                                                    />
                                                    {invalid && <p className="max-w-64 text-xs text-red-700">{invalid}</p>}
                                                </td>
                                                <td>{formatCents(priceCents(item?.sellingPrice))}</td>
                                                <td>{formatCents(rowAmounts[index])}</td>
                                                <td>
                                                    <button type="button" aria-label={`Remove ${item?.itemName ?? line.itemCode}`}
                                                        onClick={() => setLines(previous => previous.filter(row => row.itemCode !== line.itemCode))}
                                                        className={buttonClass}>
                                                        <Trash2 size={16} aria-hidden="true" />
                                                    </button>
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                        <p className="self-end text-lg font-semibold">Order total: <output aria-label="Order total">{formatCents(total)}</output></p>
                    </section>
                    <div className="flex flex-col gap-2">
                        <label htmlFor="order-remarks" className="font-semibold">Remarks (optional)</label>
                        <textarea id="order-remarks" rows={3} maxLength={10000} value={remarks}
                            onChange={event => setRemarks(event.target.value)} className={inputClass} />
                    </div>
                    <div className="flex flex-col gap-2">
                        <label htmlFor="order-notes" className="font-semibold">Notes (optional)</label>
                        <textarea id="order-notes" rows={3} maxLength={10000} value={notes}
                            onChange={event => setNotes(event.target.value)} className={inputClass} />
                    </div>
                </fieldset>
                <div className="mt-4 flex justify-end gap-2">
                    <button type="button" disabled={saving} onClick={() => navigate("/orders/sales_orders")} className={`${buttonClass} bg-background`}>Discard</button>
                    <button type="submit" disabled={loading || saving || Boolean(loadError)} className={`${buttonClass} bg-accent font-semibold hover:bg-accent-light`}>{saving ? "Saving..." : "Create"}</button>
                </div>
            </form>
        </div>
    )
}
