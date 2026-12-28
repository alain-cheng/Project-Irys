import { useEffect, useRef, useState } from "react"
import { Link } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"
import { Check, Pencil, X } from "lucide-react"
import StatusLabelV1 from "../../../components/StatusLabelV1"

const discounts = Array.from({ length: 10 }, (_, index) => `sDisc${index + 1}`)
const buttonClass = "rounded border border-border-soft p-1 hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"

export default function SalesOrderItemsTable({ orderId, items, loading, error, itemNames, onUpdated }) {
    const [editingId, setEditingId] = useState(null)
    const [quantity, setQuantity] = useState("")
    const [status, setStatus] = useState("auto")
    const [saving, setSaving] = useState(false)
    const [saveError, setSaveError] = useState(null)
    const active = useRef(true)
    const busy = useRef(false)
    useEffect(() => { active.current = true; return () => { active.current = false } }, [])

    async function confirm(detail) {
        if (busy.current) return
        if (!/^\d+(?:\.\d{1,3})?$/.test(quantity) || Number(quantity) > detail.quantity) {
            setSaveError("Enter a quantity from zero to the requested quantity, with at most three decimal places.")
            return
        }
        busy.current = true
        setSaving(true)
        setSaveError(null)
        try {
            const updated = await invoke("confirm_sales_order_detail_reservation", {
                id: detail.id,
                reservation: {
                    invoiced: Number(quantity), expectedInvoiced: detail.invoiced,
                    expectedIsClosed: detail.isClosed,
                    isClosedOverride: status === "auto" ? null : status === "closed",
                },
            })
            if (active.current) { onUpdated(updated); setEditingId(null) }
        } catch (error) {
            if (active.current) setSaveError(String(error))
        } finally {
            busy.current = false
            if (active.current) setSaving(false)
        }
    }

    return <div className="min-h-0 overflow-auto rounded-lg border border-border-soft">
        {saveError && <p role="alert" className="p-2 text-sm text-red-700">{saveError}</p>}
        <div className="min-w-full max-h-[calc(100vh-180px)]">
            <table aria-label="Sales order items" className="min-w-full">
                <thead className="sticky top-0 z-10 border"><tr>
                    <th className="sticky left-0 z-10 bg-background">Actions</th>
                    <th>Item Name</th><th>Quantity</th><th>Unit Price</th><th>Amount</th><th>Invoiced</th><th>Closed</th>
                    {discounts.map((field, index) => <th key={field}>SDisc{index + 1}</th>)}<th>Discount Type</th>
                </tr></thead>
                <tbody className="bg-background">
                    {orderId === null && <tr><td colSpan={18}>Select a sales order to view its items.</td></tr>}
                    {orderId !== null && loading && <tr><td colSpan={18} role="status">Loading sales order details...</td></tr>}
                    {orderId !== null && error && <tr className="bg-red-200"><td colSpan={18} role="alert">DB Error: {error}</td></tr>}
                    {orderId !== null && !loading && !error && !items.length && <tr><td colSpan={18}>No details found for this sales order.</td></tr>}
                    {orderId !== null && !loading && !error && items.map((detail, index) => {
                        const name = detail.itemCode == null ? "-" : itemNames[detail.itemCode] ?? "Loading..."
                        const label = `${name} (#${detail.id})`
                        const editing = editingId === detail.id
                        return <tr key={detail.id} className={editing ? "bg-accent-soft" : index % 2 === 0 ? "" : "bg-background-light"}>
                            <td className="sticky left-0 z-5 bg-inherit">
                                {editing ? <div className="flex gap-1">
                                    <button type="button" aria-label={`Confirm reservation for ${label}`} title="Confirm reservation" disabled={saving}
                                        onClick={() => confirm(detail)} className={buttonClass}><Check size={16} aria-hidden="true" /></button>
                                    <button type="button" aria-label={`Discard reservation changes for ${label}`} title="Discard changes" disabled={saving}
                                        onClick={() => { setEditingId(null); setSaveError(null) }} className={buttonClass}><X size={16} aria-hidden="true" /></button>
                                </div> : <button type="button" aria-label={`Edit reservation for ${label}`} title="Edit reservation" disabled={editingId !== null}
                                    onClick={() => { setEditingId(detail.id); setQuantity(String(detail.invoiced ?? 0)); setStatus("auto"); setSaveError(null) }}
                                    className={buttonClass}><Pencil size={16} aria-hidden="true" /></button>}
                            </td>
                            <td>{detail.itemCode == null ? name : <Link to={`/items/${detail.itemCode}`}
                                className="text-accent-strong underline hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2">
                                {name}
                            </Link>}</td><td>{detail.quantity}</td><td>{detail.unitPrice.toFixed(2)}</td>
                            <td>{detail.amount == null ? "-" : detail.amount.toFixed(2)}</td>
                            <td>{editing ? <input aria-label={`Invoiced quantity for ${label}`} type="number" min={0} max={detail.quantity} step="1.000"
                                value={quantity} onChange={event => setQuantity(event.target.value)} disabled={saving}
                                className="w-28 rounded border border-border-soft bg-background px-2 py-1" /> : detail.invoiced ?? "-"}</td>
                            <td>{editing ? <select aria-label={`Reservation status for ${label}`} value={status} onChange={event => setStatus(event.target.value)} disabled={saving}
                                className="rounded border border-border-soft bg-background px-2 py-1">
                                <option value="auto">Automatic</option><option value="open">Keep Open</option><option value="closed">Close (override)</option>
                            </select> : <StatusLabelV1 status={detail.isClosed} />}</td>
                            {discounts.map(field => <td key={field}>{detail[field] ?? "-"}</td>)}<td>{detail.sDiscId}</td>
                        </tr>
                    })}
                </tbody>
            </table>
        </div>
    </div>
}
