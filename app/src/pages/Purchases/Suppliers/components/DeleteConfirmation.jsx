import { useEffect, useRef } from "react"
import { Trash2, X } from "lucide-react"

export default function DeleteConfirmation({ supplier, onClose, onDelete, busy, error }) {
    const dialog = useRef(null)
    const cancel = useRef(null)
    useEffect(() => {
        const previous = document.activeElement
        cancel.current?.focus()
        return () => previous?.focus()
    }, [])
    function keyDown(event) {
        if (event.key === "Escape" && !busy) { event.preventDefault(); onClose() }
        if (event.key !== "Tab") return
        const buttons = [...dialog.current.querySelectorAll("button:not(:disabled)")]
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus() }
        else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus() }
    }
    return <div className="fixed inset-0 z-1000 flex items-center justify-center bg-black/40 p-4">
        <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="delete-supplier-title" onKeyDown={keyDown}
            className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-background p-4">
            <div className="flex justify-end"><button type="button" aria-label="Close delete confirmation" disabled={busy} onClick={onClose}
                className="rounded-full p-1 hover:bg-background-darker disabled:opacity-50"><X aria-hidden="true" /></button></div>
            <Trash2 size={48} aria-hidden="true" className="mx-auto text-red-600" />
            <h2 id="delete-supplier-title" className="text-center">Delete Supplier #{supplier.id}?</h2>
            <p className="wrap-break-word text-center font-semibold">{supplier.supplierName}</p>
            <p className="text-center text-sm">This permanently deletes the supplier. Suppliers referenced by other records may not be deleted.</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex gap-3">
                <button ref={cancel} type="button" disabled={busy} onClick={onClose} className="flex-1 rounded-lg border border-border-soft px-3 py-2 disabled:opacity-50">Cancel</button>
                <button type="button" disabled={busy} onClick={onDelete} className="flex-1 rounded-lg bg-red-500 px-3 py-2 text-white hover:bg-red-600 disabled:opacity-50">{busy ? "Deleting..." : "Delete"}</button>
            </div>
        </div>
    </div>
}
