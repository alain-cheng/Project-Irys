import { useEffect, useRef, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"
import { CircleX, Pencil, Save, Trash } from "lucide-react"
import Toast from "../../components/Toast"
import CopyButton from "../../components/CopyButton"
import useToast from "../../components/hooks/useToast"
import DeleteConfirmation from "./components/DeleteConfirmation"
import { supplierFields, supplierToForm, supplierPayload } from "./supplierFields"

export default function SupplierDetails() {
    const { supplierId } = useParams()
    return <SupplierRecord key={supplierId} supplierId={supplierId} />
}

function SupplierRecord({ supplierId }) {
    const navigate = useNavigate()
    const [supplier, setSupplier] = useState(null)
    const [form, setForm] = useState(() => supplierToForm(null))
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState(null)
    const [saveError, setSaveError] = useState(null)
    const [deleteError, setDeleteError] = useState(null)
    const [editing, setEditing] = useState(false)
    const [deleteOpen, setDeleteOpen] = useState(false)
    const [busy, setBusy] = useState(null)
    const [reloadKey, setReloadKey] = useState(0)
    const pending = useRef(false)
    const mounted = useRef(true)
    const { toast, showToast } = useToast()
    useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
    useEffect(() => {
        let active = true
        async function load() {
            try {
                if (!/^\d+$/.test(supplierId) || !Number.isSafeInteger(Number(supplierId))) throw new Error("Invalid supplier ID.")
                const result = await invoke("get_supplier_by_id", { id: Number(supplierId) })
                if (active) { setSupplier(result); setForm(supplierToForm(result)) }
            } catch (error) { if (active) setLoadError(String(error)) }
            finally { if (active) setLoading(false) }
        }
        load()
        return () => { active = false }
    }, [supplierId, reloadKey])

    async function save(event) {
        event.preventDefault()
        if (!editing || pending.current) return
        let payload
        try { payload = supplierPayload(form) }
        catch (error) { setSaveError(error.message); return }
        pending.current = true; setBusy("save"); setSaveError(null)
        try {
            const updated = await invoke("update_supplier", { id: supplier.id, supplier: payload })
            if (!mounted.current) return
            setSupplier(updated)
            setEditing(false)
            if (updated) { setForm(supplierToForm(updated)); showToast("Supplier records updated.") }
        } catch (error) { if (mounted.current) setSaveError(String(error)) }
        finally { pending.current = false; if (mounted.current) setBusy(null) }
    }

    async function remove() {
        if (pending.current) return
        pending.current = true; setBusy("delete"); setDeleteError(null)
        try {
            const deleted = await invoke("delete_supplier_by_id", { id: supplier.id })
            if (!mounted.current) return
            if (!deleted) { setDeleteError("Supplier no longer exists. Return to the supplier list to refresh."); return }
            navigate("/purchases/suppliers", { replace: true })
        } catch (error) { if (mounted.current) setDeleteError(String(error)) }
        finally { pending.current = false; if (mounted.current) setBusy(null) }
    }

    return <div className="mt-5 flex flex-col gap-3">
        {toast && <Toast message={toast.message} type={toast.type} />}
        {loading ? <p role="status">Loading supplier data...</p> : loadError ? <div>
            <p role="alert">Error: {loadError}</p>
            <button type="button" onClick={() => { setLoading(true); setLoadError(null); setReloadKey(key => key + 1) }}
                className="mt-2 rounded-lg border border-border-soft px-3 py-1">Retry supplier</button>
        </div> : !supplier ? <div>
            <h1>Supplier not found</h1><p>Supplier #{supplierId} no longer exists.</p>
            <Link to="/purchases/suppliers" className="text-accent-strong underline">Back to suppliers</Link>
        </div> : <>
            <div className="rounded-lg border border-border-soft bg-background px-2 py-1 text-accent-strong">Supplier: {supplier.supplierName}</div>
            <h1 className="text-text">Supplier Details</h1>
            <div className="flex justify-end gap-2 rounded-lg border border-border-soft bg-background px-2 py-3">
                {editing ? <>
                    <button key="save-supplier" type="submit" form="supplier-details-form" disabled={busy !== null}
                        className="flex items-center justify-center rounded-lg bg-green-600 px-2 py-1 text-white hover:bg-green-500 disabled:opacity-50">
                        <Save size={15} className="mr-2" aria-hidden="true" />{busy === "save" ? "Saving..." : "Save"}
                    </button>
                    <button key="discard-supplier" type="button" disabled={busy !== null} onClick={() => { setForm(supplierToForm(supplier)); setEditing(false); setSaveError(null) }}
                        className="flex items-center justify-center rounded-lg border border-border-soft bg-background px-2 py-1 text-text hover:bg-background-light disabled:opacity-50">
                        <CircleX size={15} className="mr-2" aria-hidden="true" />Discard
                    </button>
                </> : <>
                    <button key="edit-supplier" type="button" onClick={() => { setForm(supplierToForm(supplier)); setSaveError(null); setEditing(true) }}
                        className="flex items-center justify-center rounded-lg bg-accent-light px-2 py-1 text-text hover:bg-accent-strong">
                        <Pencil size={15} className="mr-2" aria-hidden="true" />Edit
                    </button>
                    <button key="delete-supplier" type="button" onClick={() => { setDeleteError(null); setDeleteOpen(true) }}
                        className="flex items-center justify-center rounded-lg bg-red-500 px-2 py-1 text-white hover:bg-red-400">
                        <Trash size={15} className="mr-2" aria-hidden="true" />Delete
                    </button>
                </>}
            </div>
            {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
            <form id="supplier-details-form" onSubmit={save} className="rounded-lg border border-border-soft bg-background p-3">
                <h2 className="mb-2 text-accent-strong">Supplier Information</h2>
                <table className="w-full"><tbody>
                    <tr><th scope="row" className="w-48 px-2 py-1 text-left">Supplier ID</th><td className="px-2 py-1">{supplier.id}</td><td><CopyButton value={supplier.id} /></td></tr>
                    {supplierFields.map((field, index) => <tr key={field.name} className={index % 2 ? "bg-background" : "bg-background-light"}>
                        <th scope="row" className="w-48 whitespace-nowrap px-2 py-1 text-left">{field.label}</th>
                        <td className="w-full px-2 py-1">{editing ? <input id={`edit-supplier-${field.name}`} name={field.name} aria-label={field.label}
                            type={field.numeric ? "number" : "text"} step={field.numeric ? "any" : undefined}
                            required={field.required} maxLength={field.length} value={form[field.name]} disabled={busy !== null}
                            onChange={event => { setForm(previous => ({ ...previous, [field.name]: event.target.value })); setSaveError(null) }}
                            className="w-full min-w-0 rounded border border-border-soft bg-background px-2 py-1 outline-none focus:border-accent-strong" />
                            : field.numeric ? supplier[field.name].toFixed(2) : supplier[field.name] || "-"}</td>
                        <td className="px-1">{!editing && <CopyButton value={supplier[field.name] ?? ""} />}</td>
                    </tr>)}
                </tbody></table>
            </form>
            {deleteOpen && <DeleteConfirmation supplier={supplier} onClose={() => setDeleteOpen(false)} onDelete={remove} busy={busy === "delete"} error={deleteError} />}
        </>}
    </div>
}
