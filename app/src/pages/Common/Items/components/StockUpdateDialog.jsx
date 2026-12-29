import { useEffect, useRef, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { LayersPlus, X } from "lucide-react"

export default function StockUpdateDialog({ item, onClose, onSaved, onReloaded }) {
    const [snapshot, setSnapshot] = useState(item)
    const [mode, setMode] = useState("set")
    const [stock, setStock] = useState(String(item.unitsInStock))
    const [badStock, setBadStock] = useState(String(item.returnStocks ?? 0))
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState(null)
    const pending = useRef(false)
    const firstInput = useRef(null)
    const dialog = useRef(null)
    const validInputs = /^\d+(?:\.\d{1,3})?$/.test(stock) && Number(stock) <= 2147483647
        && /^\d+$/.test(badStock) && Number(badStock) <= 2147483647
    // Thousandths stay within JavaScript's safe integer range at the stock limit.
    const resultingStock = mode === "add"
        ? (Math.round(snapshot.unitsInStock * 1000) + Math.round(Number(stock) * 1000)) / 1000
        : Number(stock)
    const resultingBadStock = Number(badStock) + (mode === "add" ? snapshot.returnStocks ?? 0 : 0)
    useEffect(() => {
        const previousFocus = document.activeElement
        firstInput.current?.focus()
        return () => previousFocus?.focus()
    }, [])

    async function save(event) {
        event.preventDefault()
        if (pending.current) return
        if (!validInputs) {
            setError("Enter non-negative counts up to 2,147,483,647. Stock allows three decimals; Bad Stocks requires a whole number.")
            return
        }
        if (resultingStock > 2147483647 || resultingBadStock > 2147483647) {
            setError("The resulting counts cannot exceed 2,147,483,647.")
            return
        }
        pending.current = true
        setBusy(true)
        setError(null)
        try {
            const updated = await invoke("update_item_stock", { id: item.itemCode, stock: {
                unitsInStock: resultingStock, returnStocks: resultingBadStock,
                expectedUnitsInStock: snapshot.unitsInStock, expectedReturnStocks: snapshot.returnStocks ?? null,
            } })
            onSaved(updated)
        } catch (error) { setError(String(error)) }
        finally { pending.current = false; setBusy(false) }
    }

    async function reload() {
        if (pending.current) return
        pending.current = true; setBusy(true); setError(null)
        try {
            const latest = await invoke("get_item_by_id", { id: item.itemCode })
            if (!latest) throw new Error("Item no longer exists.")
            setSnapshot(latest)
            if (mode === "set") {
                setStock(String(latest.unitsInStock)); setBadStock(String(latest.returnStocks ?? 0))
            }
            onReloaded(latest)
        } catch (error) { setError(String(error)) }
        finally { pending.current = false; setBusy(false) }
    }

    function handleKeyDown(event) {
        if (event.key === "Escape" && !busy) { event.preventDefault(); onClose() }
        if (event.key !== "Tab") return
        const controls = [...dialog.current.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled)")]
        const first = controls[0], last = controls[controls.length - 1]
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }

    return <div className="fixed inset-0 z-1000 flex items-center justify-center bg-black/40 p-4">
        <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="stock-update-title" aria-describedby="stock-update-help"
            onKeyDown={handleKeyDown} className="w-full max-w-md rounded-lg bg-background p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="stock-update-title" className="flex items-center gap-2 text-accent-strong"><LayersPlus size={20} aria-hidden="true" />Update stock</h2>
                <button type="button" aria-label="Close stock update" disabled={busy} onClick={onClose}
                    className="rounded-full p-1 hover:bg-background-darker disabled:opacity-50"><X size={20} aria-hidden="true" /></button>
            </div>
            <p className="mb-2 wrap-break-word font-semibold">{snapshot.itemName} (#{item.itemCode})</p>
            {/* <p id="stock-update-help" className="mb-3 text-sm">Stock is available, unreserved stock; exclude goods already reserved for Sales Orders. Bad Stocks is recorded separately.</p> */}
            <form noValidate onSubmit={save} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                    <label htmlFor="quick-item-stock-mode" className="text-sm font-semibold">Update mode</label>
                    <select id="quick-item-stock-mode" value={mode} disabled={busy} onChange={event => {
                        const nextMode = event.target.value
                        setMode(nextMode)
                        setStock(nextMode === "add" ? "0" : String(snapshot.unitsInStock))
                        setBadStock(nextMode === "add" ? "0" : String(snapshot.returnStocks ?? 0))
                        setError(null)
                    }} className="rounded-lg border border-border-soft bg-background px-3 py-2 outline-none focus:ring-2 focus:ring-accent-soft">
                        <option value="set">Set totals</option>
                        <option value="add">Add quantities</option>
                    </select>
                    <p id="stock-update-help" className="text-sm">{mode === "add"
                        ? "Enter the quantities received to add to the existing counts."
                        : "Enter the new total counts."}</p>
                </div>
                <div className="flex flex-col gap-1">
                    <label htmlFor="quick-item-stock" className="text-sm font-semibold">Stock</label>
                    <input ref={firstInput} id="quick-item-stock" type="number" min={0} max={2147483647} step="0.001" required
                        value={stock} onChange={event => setStock(event.target.value)} disabled={busy}
                        className="rounded-lg border border-border-soft bg-background px-3 py-2 outline-none focus:ring-2 focus:ring-accent-soft" />
                </div>
                <div className="flex flex-col gap-1">
                    <label htmlFor="quick-item-bad-stock" className="text-sm font-semibold">Bad Stocks</label>
                    <input id="quick-item-bad-stock" type="number" min={0} max={2147483647} step={1} required
                        value={badStock} onChange={event => setBadStock(event.target.value)} disabled={busy}
                        className="rounded-lg border border-border-soft bg-background px-3 py-2 outline-none focus:ring-2 focus:ring-accent-soft" />
                </div>
                {mode === "add" && validInputs && <div className="rounded-lg border border-border-soft p-2 text-sm">
                    <p>Stock: {snapshot.unitsInStock} + {Number(stock)} = <output aria-label="Resulting Stock">{resultingStock}</output></p>
                    <p>Bad Stocks: {snapshot.returnStocks ?? 0} + {Number(badStock)} = <output aria-label="Resulting Bad Stocks">{resultingBadStock}</output></p>
                </div>}
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                <div className="mt-2 flex justify-end gap-2">
                    <button type="button" disabled={busy} onClick={reload} className="rounded-lg border border-border-soft px-3 py-2 text-sm disabled:opacity-50">Reload</button>
                    <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-border-soft px-3 py-2 text-sm disabled:opacity-50">Cancel</button>
                    <button type="submit" disabled={busy} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold hover:bg-accent-light disabled:opacity-50">{busy ? "Working..." : "Save"}</button>
                </div>
            </form>
        </div>
    </div>
}
