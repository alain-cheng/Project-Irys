import { useEffect, useMemo, useState } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"
import { LayersPlus, Plus, Search, Trash2, X } from "lucide-react"

import { orderLinks } from "../../../routes/orderLinks"

import Sidebar from "../../components/Sidebar"
import Breadcrumb from "../../../components/Breadcrumb"
import Tooltip from "../../components/Tooltip"
import Toast from "../../components/Toast"
import useToast from "../../components/hooks/useToast"
import ItemDataEntry from "./components/ItemDataEntry"
import DeleteConfirmation from "./components/DeleteConfirmation"
import StockUpdateDialog from "./components/StockUpdateDialog"

function Items() {
    const navigate = useNavigate()

    //////////////////////////////////
    ///           States           ///
    //////////////////////////////////
    const [items, setItems] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [refreshKey, setRefreshKey] = useState(0)
    const [searchTerm, setSearchTerm] = useState("")
    const [sortField, setSortField] = useState("itemCode")
    const [sortDirection, setSortDirection] = useState("asc")
    const [tableMaxHeight, setTableMaxHeight] = useState(100)
    const [categoryId, setCategoryId] = useState("")
    const [categories, setCategories] = useState([])
    const [categoriesLoading, setCategoriesLoading] = useState(true)
    const [categoriesError, setCategoriesError] = useState(null)
    const [categoryReloadKey, setCategoryReloadKey] = useState(0)
    const [isAddModalOpen, setIsAddModalOpen] = useState(false)
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
    const [stockItem, setStockItem] = useState(null)
    const [isSaving, setIsSaving] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)
    const [actionError, setActionError] = useState(null)
    const { toast, showToast } = useToast()

    const {
        selectedItem,
        setSelectedItem,
    } = useOutletContext()

    useEffect(() => {
        let active = true

        async function loadItems() {
            setLoading(true)
            setError(null)
            try {
                const result = await invoke("get_all_items")
                if (active) setItems(result)
            } catch (error) {
                if (active) setError(String(error))
            } finally {
                if (active) setLoading(false)
            }
        }

        loadItems()

        return () => {
            active = false
        }
    }, [refreshKey])

    useEffect(() => {
        let active = true
        invoke("get_category_options")
            .then(result => { if (active) setCategories(result) })
            .catch(error => { if (active) setCategoriesError(String(error)) })
            .finally(() => { if (active) setCategoriesLoading(false) })
        return () => { active = false }
    }, [categoryReloadKey])

    const filteredView = useMemo(() => {
        const query = searchTerm.toLowerCase().trim()
        return items.filter(item =>
            (categoryId === "" || item.categoryId === Number(categoryId))
            && (!query || Object.values(item).some(value =>
                value != null && String(value).toLowerCase().includes(query)))
        ).sort((first, second) => {
            const comparison = sortField === "itemName"
                ? (first.itemName ?? "").localeCompare(second.itemName ?? "", undefined, { sensitivity: "base" })
                : (first[sortField] ?? 0) - (second[sortField] ?? 0)
            const result = comparison || first.itemCode - second.itemCode
            return sortDirection === "asc" ? result : -result
        })
    }, [items, searchTerm, categoryId, sortField, sortDirection])

    const selectedItemRecord = items.find(item => item.itemCode === selectedItem)

    async function handleAddItem(newItem) {
        setActionError(null)
        setIsSaving(true)

        try {
            const createdItem = await invoke("add_item", { item: newItem })
            setIsAddModalOpen(false)
            setRefreshKey(prev => prev + 1)
            showToast("Item created successfully.")
            return createdItem
        } catch (error) {
            const message = String(error)
            setActionError(message)
            showToast(message, "error")
            return null
        } finally {
            setIsSaving(false)
        }
    }

    async function handleDeleteItem(id) {
        setActionError(null)
        setIsDeleting(true)

        try {
            const deleted = await invoke("delete_item_by_id", { id })
            if (!deleted) {
                const message = `Item #${id} was not found.`
                setActionError(message)
                showToast(message, "error")
                return false
            }

            setIsDeleteModalOpen(false)
            setSelectedItem(prev => prev === id ? null : prev)
            setRefreshKey(prev => prev + 1)
            showToast("Item deleted.")
            return true
        } catch (error) {
            const message = String(error)
            setActionError(message)
            showToast(message, "error")
            return false
        } finally {
            setIsDeleting(false)
        }
    }

    return(
        <div className="flex pt-16 space-x-2">
            <Sidebar links={orderLinks} />

            <main className="ml-70 peer-data-[collapsed=true]:ml-22 transition-[margin] duration-200 motion-reduce:transition-none mr-5 flex-1 min-w-0">
                <Breadcrumb />

                <div className="flex flex-col h-full py-5 gap-2">
                    <h1 className="text-2xl text-text mb-5">Items</h1>

                    {toast && <Toast message={toast.message} type={toast.type} />}
                    {stockItem && <StockUpdateDialog key={stockItem.itemCode} item={stockItem}
                        onClose={() => setStockItem(null)}
                        onReloaded={updated => setItems(previous => previous.map(item => item.itemCode === updated.itemCode ? updated : item))}
                        onSaved={updated => {
                            setItems(previous => previous.map(item => item.itemCode === updated.itemCode ? updated : item))
                            setStockItem(null)
                            showToast("Item stock updated.")
                        }} />}

                    <ItemDataEntry
                        isOpen={isAddModalOpen}
                        onClose={() => setIsAddModalOpen(false)}
                        onSubmit={handleAddItem}
                        isSaving={isSaving}
                        error={actionError}
                    />

                    <DeleteConfirmation
                        isOpen={isDeleteModalOpen}
                        onClose={() => setIsDeleteModalOpen(false)}
                        itemId={selectedItem}
                        itemName={selectedItemRecord?.itemName}
                        onDelete={handleDeleteItem}
                        isDeleting={isDeleting}
                        error={actionError}
                    />

                    {/* Filter Controls */}
                    <div className="flex flex-wrap items-start gap-5 p-2 rounded-lg border border-border-soft bg-background">
                        <div className="flex min-w-48 flex-1 flex-col gap-1">
                            <label htmlFor="item-search" className="text-xs font-semibold">Search items</label>
                            <div className="flex h-9 items-center gap-2 rounded-lg border border-border-soft bg-background px-2 focus-within:ring-2 focus-within:ring-accent-soft">
                                <Search size={20} aria-hidden="true" className="shrink-0 text-gray-500" />
                                <input id="item-search" type="search" placeholder="Search Item..." value={searchTerm}
                                    onChange={event => setSearchTerm(event.target.value)}
                                    className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none" />
                                {searchTerm && <button type="button" aria-label="Clear item search" onClick={() => setSearchTerm("")}
                                    className="cursor-pointer rounded p-1 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent-strong">
                                    <X size={16} aria-hidden="true" />
                                </button>}
                            </div>
                        </div>
                        <div className="flex flex-wrap items-start gap-3">
                            <div className="flex flex-col gap-1">
                                <label htmlFor="item-category-filter" className="text-xs font-semibold">Category</label>
                                <select id="item-category-filter" value={categoryId} onChange={event => setCategoryId(event.target.value)}
                                    disabled={categoriesLoading || categoriesError !== null}
                                    className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-accent-soft disabled:opacity-50">
                                    <option value="">{categoriesLoading ? "Loading categories..." : "All categories"}</option>
                                    {categories.map(category => <option key={category.id} value={category.id}>{category.name} (#{category.id})</option>)}
                                </select>
                            </div>
                            <div className="flex flex-col gap-1">
                                <label htmlFor="item-sort-field" className="text-xs font-semibold">Sort by</label>
                                <select id="item-sort-field" value={sortField} onChange={event => setSortField(event.target.value)}
                                    className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-accent-soft">
                                    <option value="itemCode">ID</option>
                                    <option value="itemName">Name</option>
                                    <option value="unitsInStock">Stocks</option>
                                    <option value="returnStocks">Bad Stocks</option>
                                </select>
                            </div>
                            <div className="flex flex-col gap-1">
                                <label htmlFor="item-sort-direction" className="text-xs font-semibold">Sort direction</label>
                                <select id="item-sort-direction" value={sortDirection} onChange={event => setSortDirection(event.target.value)}
                                    className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-accent-soft">
                                    <option value="asc">Ascending</option>
                                    <option value="desc">Descending</option>
                                </select>
                            </div>
                        </div>
                        <div className="flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-3 text-xs">
                                <label htmlFor="item-table-height" className="font-semibold">Table Height</label>
                                <span>{tableMaxHeight}</span>
                            </div>
                            <input id="item-table-height" type="range" min={25} max={100} step={1}
                                value={tableMaxHeight} onChange={event => setTableMaxHeight(Number(event.target.value))}
                                className="h-9 cursor-pointer accent-accent" />
                        </div>
                        {categoriesError && <div>
                            <p role="alert" className="text-sm text-red-700">Category filter unavailable: {categoriesError}</p>
                            <button type="button" onClick={() => {
                                setCategoriesLoading(true)
                                setCategoriesError(null)
                                setCategoryReloadKey(key => key + 1)
                            }} className="mt-1 rounded border border-border-soft px-2 py-1 text-sm hover:bg-accent-soft">
                                Retry categories
                            </button>
                        </div>}
                    </div>

                    {/* Actions */}
                    <div className="mb-2 flex flex-wrap items-center rounded-lg border border-border-soft bg-background">
                        <div className="relative group rounded-l-lg hover:bg-background-darker">
                            <button
                                type="button"
                                aria-label="Add new item"
                                className="flex h-10 w-10 cursor-pointer items-center justify-center"
                                onClick={() => {
                                    setActionError(null)
                                    setIsAddModalOpen(true)
                                }}
                            >
                                <Plus size={25} aria-hidden="true" />
                            </button>
                            <Tooltip text="Add New Item" />
                        </div>

                        <div className="relative group hover:bg-background-darker">
                            <button type="button" aria-label="Update selected item stock"
                                disabled={!selectedItemRecord || loading || isDeleting}
                                onClick={() => setStockItem(selectedItemRecord)}
                                className="flex h-10 w-10 cursor-pointer items-center justify-center disabled:cursor-default disabled:text-gray-300">
                                <LayersPlus size={25} aria-hidden="true" />
                            </button>
                            <Tooltip text={selectedItemRecord ? "Update Selected Item Stock" : "Select an item to update stock"} />
                        </div>

                        <div className="relative group hover:bg-background-darker">
                            <button
                                type="button"
                                aria-label="Delete selected item"
                                disabled={!selectedItemRecord || loading || isDeleting}
                                className="flex h-10 w-10 cursor-pointer items-center justify-center disabled:cursor-default disabled:text-gray-300"
                                onClick={() => {
                                    setActionError(null)
                                    setIsDeleteModalOpen(true)
                                }}
                            >
                                <Trash2 size={23} aria-hidden="true" />
                            </button>
                            <Tooltip text={selectedItemRecord ? "Delete Selected Item" : "Select an item to delete"} />
                        </div>

                    </div>

                    <div className="flex-1 min-h-0">
                        <div className="w-full overflow-auto" style={{ maxHeight: `calc(var(--spacing, 0.25rem) * ${tableMaxHeight})` }}>
                            <table className="bg-background">
        
                                <thead className="sticky top-0 z-10 bg-background border">
                                    <tr>
                                        <th className="sticky left-0 top-0 z-10 bg-background">ID</th>
                                        <th>Item Name</th>
                                        <th>Stocks</th>
                                        <th>Bad Stocks</th>
                                        <th>Unit Code</th>
                                        <th>Comm</th>
                                        <th>Term Code</th>
                                        <th>Location ID</th>
                                        <th>Category ID</th>
                                        <th>Wholesale Price</th>
                                        <th>Wholesale Discount</th>
                                        <th>Retail 1 Price</th>
                                        <th>Retail 1 Discount</th>
                                        <th>Retail 2 Price</th>
                                        <th>Retail 2 Discount</th>
                                        <th>Purchase Price</th>
                                        <th>Purchase Discount</th>
                                        <th>Special Price</th>
                                        <th>Special Discount</th>
                                        <th>Average Cost</th>
                                        <th>Remarks</th>
                                    </tr>
                                </thead>
        
                                <tbody>
                                    {loading && (
                                        <tr>
                                            <td colSpan={21} role="status">Loading items...</td>
                                        </tr>
                                    )}
                                    {error && (
                                        <tr className="bg-red-200">
                                            <td colSpan={21} role="alert">DB Error: {error}</td>
                                        </tr>
                                    )}
                                    {!loading && !error && filteredView.length === 0 && (
                                        <tr>
                                            <td colSpan={21}>{items.length === 0 ? "No items found." : categoryId !== ""
                                                ? "No items match the selected filters." : "No items match your search."}</td>
                                        </tr>
                                    )}
                                    {filteredView.map((item, index) => (
                                        <tr 
                                            key={item.itemCode}
                                            onClick={() => setSelectedItem(
                                                prev => prev === item.itemCode ? 0 : item.itemCode
                                            )}
                                            onDoubleClick={() => navigate(`/items/${item.itemCode}`)}
                                            className={`
                                                ${selectedItem === item.itemCode
                                                    ? "bg-yellow-200"
                                                    : index % 2 === 0
                                                        ? "bg-background"
                                                        : "bg-background-light"
                                                }
                                                hover:bg-accent-soft transition cursor-pointer
                                            `}
                                        >
                                            <td className="sticky left-0 z-5 bg-inherit">{item.itemCode}</td>
                                            <td>{item.itemName}</td>
                                            <td>{item.unitsInStock}</td>
                                            <td>{item.returnStocks ?? "-"}</td>
                                            <td>{item.unitCode ?? "-"}</td>
                                            <td>{item.itemCommission}</td>
                                            <td>{item.termCode ?? "-"}</td>
                                            <td>{item.itemLocationId ?? "-"}</td>
                                            <td>{item.categoryId ?? "-"}</td>
                                            <td>{item.sellingPrice.toFixed(2)}</td>
                                            <td>{item.sDiscId}</td>
                                            <td>{item.r1SPrice.toFixed(2)}</td>
                                            <td>{item.r1DiscId}</td>
                                            <td>{item.r2Price.toFixed(2)}</td>
                                            <td>{item.r2DiscId}</td>
                                            <td>{item.purchasePrice.toFixed(2)}</td>
                                            <td>{item.pDiscId}</td>
                                            <td>{item.spPrice.toFixed(2)}</td>
                                            <td>{item.spDiscId}</td>
                                            <td>{item.averageCost.toFixed(2)}</td>
                                            <td>{item.remarks}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>    
                        </div>
                    </div>
                </div>
            </main>
        </div>
    )
}

export default Items
