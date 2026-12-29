import { useEffect, useMemo, useState } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Archive, Plus, Search, SquarePen, UserRoundX, X } from "lucide-react"

import { invoke } from "@tauri-apps/api/core"

import Tooltip from "../../components/Tooltip.jsx"
import CustomerDataEntry from "./components/CustomerDataEntry.jsx"
import Toast from "../../components/Toast.jsx"
import DeleteConfirmation from "./components/DeleteConfirmation.jsx"
import ArchiveConfirmation from "./components/ArchiveConfirmation"

import useToast from "../../components/hooks/useToast.js"


function Customers() {
    const navigate = useNavigate()

    const {
        selectedCustomer,
        setSelectedCustomer
    } = useOutletContext()

    const { // Toast controller
        toast,
        showToast,
    } = useToast()

    const [refreshKey, setRefreshKey] = useState(0)
    const [searchTerm, setSearchTerm] = useState("")
    const [sortField, setSortField] = useState("id")
    const [sortDirection, setSortDirection] = useState("asc")
    const [customerType, setCustomerType] = useState("all")
    const [tableMaxHeight, setTableMaxHeight] = useState(100)
    const [isAddModalOpen, setIsAddModalOpen] = useState(false)
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [archiveCustomer, setArchiveCustomer] = useState(null)
    const [isArchiving, setIsArchiving] = useState(false)
    const [archiveError, setArchiveError] = useState(null)
    const [customers, setCustomers] = useState(null)
    const [loading, setLoading] = useState(false)
    const [hasLoaded, setHasLoaded] = useState(false)
    const [error, setError] = useState(null)

    // Load all customers from database
    useEffect(() => {
        async function getAllCustomers() {
            setLoading(true)
            setError(null)
            setHasLoaded(false)
            
            try {
                const result = await invoke("get_all_customers")
                setCustomers(result)
                setHasLoaded(true)
            } catch (error) {
                setError(String(error.message))
            } finally {
                setLoading(false)
            }
        }

        getAllCustomers()
    }, [refreshKey])

    // Compose search and type filtering before sorting a copy of the matching rows.
    const filteredView = useMemo(() => {
        const query = searchTerm.toLowerCase().trim()

        return (customers ?? []).filter(customer => {
            if (customer.isArchived) return false
            const type = customer.customerType?.trim().toLowerCase() ?? ""
            const matchesType = customerType === "all"
                || (customerType === "others" ? !["wholesale", "retail"].includes(type) : type === customerType)
            const matchesSearch = !query || Object.values(customer).some(value =>
                value != null && String(value).toLowerCase().includes(query))
            return matchesType && matchesSearch
        }).sort((first, second) => {
            const comparison = sortField === "startDate"
                ? (first.startDate ?? "").localeCompare(second.startDate ?? "") || first.id - second.id
                : first.id - second.id
            return sortDirection === "asc" ? comparison : -comparison
        })
    }, [customers, searchTerm, customerType, sortField, sortDirection])

    const selectedActiveCustomer = filteredView.find(customer => customer.id === selectedCustomer)

    async function handleArchiveCustomer(id) {
        setArchiveError(null)
        setIsArchiving(true)
        try {
            const archived = await invoke("archive_customer", { id })
            if (!archived) { setArchiveError(`Customer #${id} no longer exists.`); return }
            setCustomers(previous => previous?.filter(customer => customer.id !== id) ?? [])
            setSelectedCustomer(previous => previous === id ? null : previous)
            setArchiveCustomer(null)
            showToast("Customer archived.")
        } catch (error) { setArchiveError(String(error)) }
        finally { setIsArchiving(false) }
    }


    async function handleAddCustomer(newCustomer) {
        setError(null)
        setIsSaving(true)

        try {
            const createdCustomer = await invoke("add_customer", { customer: newCustomer })

            if (createdCustomer) showToast("Customer created successfully.")

            setIsAddModalOpen(false)
            setRefreshKey(prev => prev + 1)

            return createdCustomer
        } catch (error) {
            const message = String(error)
            setError(message)
            showToast(message, "error")

            return null
        } finally {
            setIsSaving(false)
        }
    }

    async function handleDeleteCustomer(id) {
        setError(null)

        try {
            const deleted = await invoke("delete_customer_by_id", { id: id })

            if (!deleted) {
                showToast(`Customer #${id} was not found.`, "error")
                return false
            }

            setIsDeleteModalOpen(false)
            setRefreshKey(prev => prev + 1)
            setSelectedCustomer(prev => prev === id ? null : prev)

            showToast("Customer deleted.")

            return true
        } catch (error) {
            const message = String(error)
            setError(message)
            showToast(message, "error")
            return false
        }
    }

    return(
        <div className="flex flex-col gap-2 h-full">
            <h1 className="text-2xl text-text">Customers</h1>
            {archiveCustomer && <ArchiveConfirmation customer={archiveCustomer} onClose={() => setArchiveCustomer(null)}
                onArchive={handleArchiveCustomer} busy={isArchiving} error={archiveError} />}
            
            {/* To summon a toast, see `useToast.js` for example usage */}
            {toast && (
                <Toast message={toast.message} type={toast.type} />
            )}

            <CustomerDataEntry 
                isOpen={isAddModalOpen}
                onClose={() => setIsAddModalOpen(false)}
                onSubmit={handleAddCustomer}
                isSaving={isSaving}
            />

            <DeleteConfirmation
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                customerId={selectedCustomer}
                onDelete={handleDeleteCustomer}
            />

            {/* Filters */}
            <div className="flex flex-wrap items-start gap-5 p-2 rounded-lg border border-border-soft bg-background">
                <div className="flex min-w-48 flex-1 flex-col gap-1">
                    <label htmlFor="customer-search" className="text-xs font-semibold">Search customers</label>
                    <div className="flex h-9 items-center gap-2 rounded-lg border border-border-soft bg-background px-2 focus-within:ring-2 focus-within:ring-accent-soft">
                        <Search size={20} aria-hidden="true" className="shrink-0 text-gray-500" />
                        <input id="customer-search" type="search"
                            className="min-w-0 flex-1 bg-transparent py-2 text-xs outline-none"
                            value={searchTerm} onChange={event => setSearchTerm(event.target.value)}
                            placeholder="Search Customer..." />
                        {searchTerm && <button type="button" aria-label="Clear customer search"
                            onClick={() => setSearchTerm("")}
                            className="cursor-pointer rounded p-1 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent-strong">
                            <X size={16} aria-hidden="true" />
                        </button>}
                    </div>
                </div>
                <div className="flex flex-wrap items-start gap-3">
                    <div className="flex flex-col gap-1">
                        <label htmlFor="customer-type-filter" className="text-xs font-semibold">Customer type</label>
                        <select id="customer-type-filter" value={customerType} onChange={event => setCustomerType(event.target.value)}
                            className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-accent-soft">
                            <option value="all">All</option>
                            <option value="wholesale">Wholesale</option>
                            <option value="retail">Retail</option>
                            <option value="others">Others</option>
                        </select>
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="customer-sort-field" className="text-xs font-semibold">Sort by</label>
                        <select id="customer-sort-field" value={sortField} onChange={event => setSortField(event.target.value)}
                            className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-accent-soft">
                            <option value="id">ID</option>
                            <option value="startDate">Start Date</option>
                        </select>
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="customer-sort-direction" className="text-xs font-semibold">Sort direction</label>
                        <select id="customer-sort-direction" value={sortDirection} onChange={event => setSortDirection(event.target.value)}
                            className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-accent-soft">
                            <option value="asc">Ascending</option>
                            <option value="desc">Descending</option>
                        </select>
                    </div>
                </div>
                <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                        <label htmlFor="customer-table-height" className="font-semibold">Table Height</label>
                        <span>{tableMaxHeight}</span>
                    </div>
                    <input id="customer-table-height" type="range" min={25} max={100} step={1}
                        value={tableMaxHeight} onChange={event => setTableMaxHeight(Number(event.target.value))}
                        className="h-9 cursor-pointer accent-accent" />
                </div>
            </div>
            
            {/* Actions */}
            <div className="flex items-center rounded-lg border border-border-soft bg-background">
                {/* Add Customer */}
                <div className="relative group rounded-l-lg hover:bg-background-darker">
                    <button
                        className="flex items-center justify-center w-10 h-10 cursor-pointer"
                        onClick={() => setIsAddModalOpen(true)}
                    >
                        <Plus size={25}/>
                    </button>
                    <Tooltip text="Add New Customer" />
                </div>

                {/* Archive */}
                <div className="group relative hover:bg-background-darker">
                    <button type="button" aria-label="Archive selected customer" disabled={!selectedActiveCustomer || loading || isArchiving}
                        onClick={() => { setArchiveError(null); setArchiveCustomer(selectedActiveCustomer) }}
                        className="flex h-10 w-10 cursor-pointer items-center justify-center disabled:cursor-default disabled:text-gray-300">
                        <Archive size={25} aria-hidden="true" />
                    </button>
                    <Tooltip text={selectedActiveCustomer ? "Archive Selected Customer" : "Select a customer to archive"} />
                </div>

                {/* Delete Customer */}
                <div className={`relative group ${!selectedCustomer ? "" : "hover:bg-background-darker" }`}> 
                    <button
                        className="flex items-center justify-center w-10 h-10 cursor-pointer disabled:text-gray-200"
                        onClick={() => setIsDeleteModalOpen(true) }
                        disabled={!selectedCustomer}
                    >
                        <UserRoundX size={25}/>
                    </button>
                    
                    <Tooltip text={ selectedCustomer ? "Delete Selected Customer" : "Select a customer to delete"} />
                </div> 

                <div className={`relative group ${!selectedCustomer ? "" : "hover:bg-background-darker" }`}>
                    <button
                        className="flex items-center justify-center w-10 h-10 cursor-pointer disabled:text-gray-200"
                        onClick={() => navigate(`/orders/customers/${selectedCustomer}`)}
                        disabled={!selectedCustomer}
                    >
                        <SquarePen size={25}/>
                    </button>

                    <Tooltip text={ selectedCustomer ? "Edit Selected Customer" : "Select a customer to edit"} />
                </div>
                

            </div>
            
            {/* table container */}
            <div className="min-h-0 overflow-auto rounded-lg border border-border-soft">
                <div className="min-w-full" style={{ maxHeight: `calc(var(--spacing, 0.25rem) * ${tableMaxHeight})` }}>
                    <table className="min-w-full">

                        {/* header */}
                        <thead className="sticky top-0 z-10 border">
                            <tr>
                                <th className="sticky left-0 top-0 z-10">ID</th>
                                <th>Company Name</th>
                                <th>Contact Name</th>
                                <th>Contact Title</th>
                                <th>Address</th>
                                <th>City</th>
                                <th>Province</th>
                                <th>Zip Code</th>
                                <th>Phone No.</th>
                                <th>FAX</th>
                                <th>Alarm</th>
                                <th>Employee ID</th>
                                <th>Price Level</th>
                                <th>Credit Limit</th>
                                <th>Balance</th>
                                <th>Credit</th>
                                <th>Inventory Balance</th>
                                <th>TIN</th>
                                <th>Area Code</th>
                                <th>Customer Code</th>
                                <th>Customer Area</th>
                                <th>Customer Agent</th>
                                <th>Agent Name</th>
                                <th>Customer Type</th>
                                <th>Start Date</th>
                                <th>SM Code</th>
                                <th>Term</th>
                                <th>Term Code</th>
                                <th>P Type</th>
                                <th>Remarks</th>
                            </tr>
                        </thead>

                        {/* body */}
                        <tbody className="border">
                            {loading && (
                                <tr>
                                    <td colSpan={30}>Loading customers...</td>
                                </tr>
                            )}

                            {error && (
                                <tr className="bg-red-200">
                                    <td colSpan={30}>DB Error: {error}</td>
                                </tr>
                            )}

                            {hasLoaded && !loading && !error && filteredView.length === 0 && (
                                <tr>
                                    <td colSpan={30}>{searchTerm.trim() || customerType !== "all"
                                        ? "No customers match the selected filters."
                                        : "No customers found."}</td>
                                </tr>
                            )}

                            {filteredView.map((customer, index) => (
                                <tr
                                    key={customer.id}
                                    onClick={() => setSelectedCustomer(
                                        prev => prev === customer.id ? 0 : customer.id
                                    )}
                                    onDoubleClick={() => navigate(`/orders/customers/${customer.id}`)}
                                    className={`
                                        ${selectedCustomer === customer.id
                                            ? "bg-yellow-200"
                                            : customer.alarm
                                                ? "bg-red-200"
                                                : index % 2 === 0
                                                    ? "bg-background"
                                                    : "bg-background-light"
                                        }
                                        hover:bg-accent-soft transition cursor-pointer
                                    `}
                                >
                                    <td className="sticky left-0 z-5">{customer.id}</td>
                                    <td>{customer.companyName}</td>
                                    <td>{customer.contactName}</td>
                                    <td>{customer.contactTitle}</td>
                                    <td>{customer.address}</td>
                                    <td>{customer.city}</td>
                                    <td>{customer.province}</td>
                                    <td>{customer.zipCode}</td>
                                    <td>{customer.phone}</td>
                                    <td>{customer.fax}</td>
                                    <td>{customer.alarm ? "Yes" : "No"}</td>
                                    <td>{customer.employeeId}</td>
                                    <td>{customer.priceLvl}</td>
                                    <td>{customer.creditLimit}</td>
                                    <td>{customer.balance}</td>
                                    <td>{customer.credit}</td>
                                    <td>{customer.invBalance}</td>
                                    <td>{customer.tin}</td>
                                    <td>{customer.areaCode}</td>
                                    <td>{customer.customerCode}</td>
                                    <td>{customer.customerArea}</td>
                                    <td>{customer.customerAgent}</td>
                                    <td>{customer.agentName}</td>
                                    <td>{customer.customerType}</td>
                                    <td>{customer.startDate}</td>
                                    <td>{customer.smCode}</td>
                                    <td>{customer.term}</td>
                                    <td>{customer.termCode}</td>
                                    <td>{customer.pType}</td>
                                    <td>{customer.remarks}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    )
}

export default Customers
