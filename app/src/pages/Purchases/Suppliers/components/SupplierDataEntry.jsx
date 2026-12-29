import { useEffect, useRef, useState } from "react"
import { X } from "lucide-react"

import { supplierFields as fields, supplierPayload } from "../supplierFields"

const initial = Object.fromEntries(fields.map(field => [field.name, ""]))

export default function SupplierDataEntry({ onClose, onSubmit, isSaving, error }) {
    const [form, setForm] = useState(initial)
    const [validationError, setValidationError] = useState(null)
    const pending = useRef(false)
    const firstInput = useRef(null)
    const dialog = useRef(null)
    useEffect(() => {
        const previousFocus = document.activeElement
        firstInput.current?.focus()
        return () => previousFocus?.focus()
    }, [])

    async function submit(event) {
        event.preventDefault()
        if (pending.current || isSaving) return
        let supplier
        try { supplier = supplierPayload(form) }
        catch (error) { setValidationError(error.message); return }
        pending.current = true
        setValidationError(null)
        try { await onSubmit(supplier) } finally { pending.current = false }
    }

    function handleKeyDown(event) {
        if (event.key === "Escape" && !isSaving) { event.preventDefault(); onClose() }
        if (event.key !== "Tab") return
        const controls = [...dialog.current.querySelectorAll("input:not(:disabled), button:not(:disabled)")]
        if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus() }
        else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus() }
    }

    return <div className="fixed inset-0 z-1000 flex items-center justify-center bg-black/40 p-4">
        <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="add-supplier-title" onKeyDown={handleKeyDown}
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col gap-3 overflow-hidden rounded-lg bg-background p-4">
            <div className="flex items-center justify-between">
                <h2 id="add-supplier-title" className="text-accent-strong">Add Supplier</h2>
                <button type="button" aria-label="Close add supplier" disabled={isSaving} onClick={onClose} className="rounded-full p-1 hover:bg-background-darker disabled:opacity-50"><X aria-hidden="true" /></button>
            </div>
            <form id="supplier-form" onSubmit={submit} className="min-h-0 overflow-y-auto border-y border-border-soft py-3">
                <fieldset disabled={isSaving} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {fields.map(field => <div key={field.name} className={`flex min-w-0 flex-col gap-1 ${field.wide ? "sm:col-span-2" : ""}`}>
                        <label htmlFor={`new-supplier-${field.name}`} className="text-sm font-medium">{field.label}</label>
                        <input ref={field.name === "supplierName" ? firstInput : undefined} id={`new-supplier-${field.name}`} name={field.name}
                            type={field.numeric ? "number" : "text"} step={field.numeric ? "any" : undefined} placeholder={field.numeric ? "0.00" : undefined}
                            maxLength={field.length} required={field.required} value={form[field.name]}
                            onChange={event => { setForm(previous => ({ ...previous, [field.name]: event.target.value })); setValidationError(null) }}
                            className="min-w-0 rounded-lg border border-border-soft bg-background px-2 py-1 outline-none focus:ring-2 focus:ring-accent-soft" />
                    </div>)}
                </fieldset>
            </form>
            {(validationError || error) && <p role="alert" className="text-sm text-red-700">{validationError || error}</p>}
            <div className="flex justify-end gap-2">
                <button type="button" disabled={isSaving} onClick={onClose} className="rounded-lg border border-border-soft px-3 py-1 disabled:opacity-50">Cancel</button>
                <button type="submit" form="supplier-form" disabled={isSaving} className="rounded-lg bg-green-500 px-3 py-1 text-white hover:bg-green-600 disabled:opacity-50">{isSaving ? "Saving..." : "Add Supplier"}</button>
            </div>
        </div>
    </div>
}
