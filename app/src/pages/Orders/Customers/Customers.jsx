import { useEffect, useMemo, useState } from "react"
import { useNavigate, useOutletContext } from "react-router-dom"
import { Plus, Search, SquarePen, UserRoundX } from "lucide-react"

import { invoke } from "@tauri-apps/api/core"

import Tooltip from "../../components/Tooltip.jsx"
import CustomerDataEntry from "./components/CustomerDataEntry.jsx"
import Toast from "../../components/Toast.jsx"
import DeleteConfirmation from "./components/DeleteConfirmation.jsx"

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
    const [isAddModalOpen, setIsAddModalOpen] = useState(false)
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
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

    // Sets the actual displayed data (customers) in the Table, 
    // while also capable of handling filtering actions (i.e. search)
    const filteredView = useMemo(() => {
        const query = searchTerm.toLowerCase().trim()

        if (!query) return customers

        return customers.filter(customer =>
            Object.values(customer).some(value => 
                String(value)
                    .toLowerCase()
                    .includes(query)
            )
        )
    }, [customers, searchTerm])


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
            
            {/* Toolbar */}
            <div
                className="flex items-center rounded-lg border border-border-soft bg-background"
            >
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
                

                {/* Search bar */}
                <div className="relative flex flex-row items-center justify-center">
                    <Search size={20} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input 
                        type="text"
                        className="flex-1 pl-10 py-2 h-10 border border-border-soft bg-background text-sm"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search Customer..."
                    />
                </div>
            </div>
            
            {/* table container */}
            <div className="min-h-0 overflow-auto rounded-lg border border-border-soft">
                <div className="min-w-full max-h-[calc(100vh-180px)] ">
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

                            {customers && filteredView.map((customer, index) => (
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