import { useEffect, useMemo, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { useNavigate } from "react-router-dom"
import { Plus, Search, X } from "lucide-react"
import Tooltip from "../../components/Tooltip"
import Toast from "../../components/Toast"
import useToast from "../../components/hooks/useToast"
import SupplierDataEntry from "./components/SupplierDataEntry"

const columns = [
    ["ID", "id"], ["Supplier Name", "supplierName"], ["Contact Name", "contactName"],
    ["Contact Title", "contactTitle"], ["Address", "address"], ["City", "city"],
    ["Province", "province"], ["Zip Code", "zipCode"], ["Phone", "phone"], ["Fax", "fax"],
    ["Balance", "balance"], ["Purchase Balance", "purchaseBalance"], ["Credit", "credit"], ["TIN", "tin"],
]
const financialFields = new Set(["balance", "purchaseBalance", "credit"])
const selectClass = "h-9 rounded-lg border border-border-soft bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-accent-soft"

function Suppliers() {
    const navigate = useNavigate()
    const [suppliers, setSuppliers] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [reloadKey, setReloadKey] = useState(0)
    const [searchTerm, setSearchTerm] = useState("")
    const [sortField, setSortField] = useState("id")
    const [sortDirection, setSortDirection] = useState("asc")
    const [tableMaxHeight, setTableMaxHeight] = useState(100)
    const [isAddOpen, setIsAddOpen] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [saveError, setSaveError] = useState(null)
    const { toast, showToast } = useToast()

    useEffect(() => {
        let active = true
        invoke("get_all_suppliers")
            .then(result => { if (active) setSuppliers(result) })
            .catch(error => { if (active) setError(String(error)) })
            .finally(() => { if (active) setLoading(false) })
        return () => { active = false }
    }, [reloadKey])

    const displayedSuppliers = useMemo(() => {
        const query = searchTerm.trim().toLowerCase()
        return suppliers.filter(supplier => !query || Object.values(supplier).some(value =>
            value != null && String(value).toLowerCase().includes(query)
        )).sort((first, second) => {
            const comparison = sortField === "supplierName"
                ? first.supplierName.localeCompare(second.supplierName, undefined, { sensitivity: "base" }) || first.id - second.id
                : first.id - second.id
            return sortDirection === "asc" ? comparison : -comparison
        })
    }, [suppliers, searchTerm, sortField, sortDirection])

    function reload() {
        setLoading(true)
        setError(null)
        setReloadKey(key => key + 1)
    }

    async function addSupplier(supplier) {
        setIsSaving(true)
        setSaveError(null)
        try {
            const created = await invoke("add_supplier", { supplier })
            setIsAddOpen(false)
            reload()
            showToast("Supplier created successfully.")
            return created
        } catch (error) {
            setSaveError(String(error))
            return null
        } finally { setIsSaving(false) }
    }

    return <div className="flex h-full flex-col gap-2 py-5">
        <h1 className="text-2xl text-text">Suppliers</h1>
        {toast && <Toast message={toast.message} type={toast.type} />}
        {isAddOpen && <SupplierDataEntry onClose={() => setIsAddOpen(false)} onSubmit={addSupplier} isSaving={isSaving} error={saveError} />}

        {/* Filters */}
        <div className="flex flex-wrap items-start gap-5 rounded-lg border border-border-soft bg-background p-2">
            <div className="flex min-w-48 flex-1 flex-col gap-1">
                <label htmlFor="supplier-search" className="text-xs font-semibold">Search suppliers</label>
                <div className="flex h-9 items-center gap-2 rounded-lg border border-border-soft bg-background px-2 focus-within:ring-2 focus-within:ring-accent-soft">
                    <Search size={20} aria-hidden="true" className="shrink-0 text-gray-500" />
                    <input id="supplier-search" type="search" placeholder="Search Supplier..." value={searchTerm}
                        onChange={event => setSearchTerm(event.target.value)} className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" />
                    {searchTerm && <button type="button" aria-label="Clear supplier search" onClick={() => setSearchTerm("")}
                        className="cursor-pointer rounded p-1 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent-strong">
                        <X size={16} aria-hidden="true" />
                    </button>}
                </div>
            </div>
            <div className="flex flex-wrap items-start gap-3">
                <div className="flex flex-col gap-1">
                    <label htmlFor="supplier-sort-field" className="text-xs font-semibold">Sort by</label>
                    <select id="supplier-sort-field" value={sortField} onChange={event => setSortField(event.target.value)} className={selectClass}>
                        <option value="id">ID</option><option value="supplierName">Name</option>
                    </select>
                </div>
                <div className="flex flex-col gap-1">
                    <label htmlFor="supplier-sort-direction" className="text-xs font-semibold">Sort direction</label>
                    <select id="supplier-sort-direction" value={sortDirection} onChange={event => setSortDirection(event.target.value)} className={selectClass}>
                        <option value="asc">Ascending</option><option value="desc">Descending</option>
                    </select>
                </div>
            </div>
            <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-3 text-xs">
                    <label htmlFor="supplier-table-height" className="font-semibold">Table Height</label><span>{tableMaxHeight}</span>
                </div>
                <input id="supplier-table-height" type="range" min={25} max={100} step={1} value={tableMaxHeight}
                    onChange={event => setTableMaxHeight(Number(event.target.value))} className="h-9 cursor-pointer accent-accent" />
            </div>
        </div>

        {/* Actions */}
        <div className="flex items-center rounded-lg border border-border-soft bg-background">
            <div className="group relative rounded-l-lg hover:bg-background-darker">
                <button type="button" aria-label="Add new supplier" onClick={() => { setSaveError(null); setIsAddOpen(true) }}
                    className="flex h-10 w-10 cursor-pointer items-center justify-center">
                    <Plus size={25} aria-hidden="true" />
                </button>
                <Tooltip text="Add New Supplier" />
            </div>
        </div>

        <div className="min-h-0 overflow-auto rounded-lg border border-border-soft" style={{ maxHeight: `calc(var(--spacing, 0.25rem) * ${tableMaxHeight})` }}>
            <table aria-label="Suppliers" className="min-w-full">
                <thead className="sticky top-0 z-10 border"><tr>
                    {columns.map(([label, field], index) => <th key={field} className={index === 0 ? "sticky left-0 top-0 z-10" : undefined}>{label}</th>)}
                </tr></thead>
                <tbody className="border">
                    {loading && <tr><td colSpan={columns.length} role="status">Loading suppliers...</td></tr>}
                    {error && <tr className="bg-red-200"><td colSpan={columns.length}>
                        <p role="alert">DB Error: {error}</p><button type="button" onClick={reload} className="rounded border border-border-soft px-2 py-1">Retry suppliers</button>
                    </td></tr>}
                    {!loading && !error && !displayedSuppliers.length && <tr><td colSpan={columns.length}>
                        {searchTerm.trim() ? "No suppliers match your search." : "No suppliers found."}
                    </td></tr>}
                    {!loading && !error && displayedSuppliers.map((supplier, index) => <tr key={supplier.id}
                        onDoubleClick={() => navigate(`/purchases/suppliers/${supplier.id}`)}
                        className={`${index % 2 === 0 ? "bg-background" : "bg-background-light"} cursor-pointer transition hover:bg-accent-soft`}>
                        {columns.map(([, field], index) => <td key={field} className={index === 0 ? "sticky left-0 z-5 bg-inherit" : undefined}>
                            {financialFields.has(field) ? supplier[field].toFixed(2) : supplier[field] ?? "-"}
                        </td>)}
                    </tr>)}
                </tbody>
            </table>
        </div>
    </div>
}

export default Suppliers
