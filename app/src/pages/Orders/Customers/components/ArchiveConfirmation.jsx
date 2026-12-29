import { useEffect, useRef } from "react"
import { Archive, X } from "lucide-react"

export default function ArchiveConfirmation({ customer, onClose, onArchive, busy, error }) {
    const dialog = useRef(null)
    const cancel = useRef(null)
    const pending = useRef(false)
    useEffect(() => {
        const previous = document.activeElement
        cancel.current?.focus()
        return () => previous?.focus()
    }, [])
    async function confirm() {
        if (pending.current || busy) return
        pending.current = true
        try { await onArchive(customer.id) } finally { pending.current = false }
    }
    function keyDown(event) {
        if (event.key === "Escape" && !busy) { event.preventDefault(); onClose() }
        if (event.key !== "Tab") return
        const buttons = [...dialog.current.querySelectorAll("button:not(:disabled)")]
        if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus() }
        else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus() }
    }
    return <div className="fixed inset-0 z-1000 flex items-center justify-center bg-black/40 p-4">
        <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="archive-customer-title" onKeyDown={keyDown}
            className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-background p-4">
            <div className="flex justify-end"><button type="button" aria-label="Close archive confirmation" disabled={busy} onClick={onClose}
                className="rounded-full p-1 hover:bg-background-darker disabled:opacity-50"><X aria-hidden="true" /></button></div>
            <Archive size={48} aria-hidden="true" className="mx-auto text-accent-strong" />
            <h2 id="archive-customer-title" className="text-center">Archive Customer #{customer.id}?</h2>
            <p className="wrap-break-word text-center font-semibold">{customer.companyName || customer.contactName || `Customer #${customer.id}`}</p>
            <p className="text-center text-sm">The customer will be hidden from active customer lists. Their record and existing transaction references will be kept.</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex gap-3">
                <button ref={cancel} type="button" disabled={busy} onClick={onClose} className="flex-1 rounded-lg border border-border-soft px-3 py-2 disabled:opacity-50">Cancel</button>
                <button type="button" disabled={busy} onClick={confirm} className="flex-1 rounded-lg bg-accent px-3 py-2 font-semibold hover:bg-accent-light disabled:opacity-50">{busy ? "Archiving..." : "Archive"}</button>
            </div>
        </div>
    </div>
}
