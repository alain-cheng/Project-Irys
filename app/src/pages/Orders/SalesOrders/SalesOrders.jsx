import { useEffect, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { invoke } from "@tauri-apps/api/core"
import { Plus } from "lucide-react"

import StatusLabelV1 from "../../components/StatusLabelV1"
import StatusLabelV2 from "../../components/StatusLabelV2"
import CustomerCombobox from "./components/CustomerCombobox"
import Tooltip from "../../components/Tooltip"

const discountColumns = Array.from({ length: 10 }, (_, index) => ({
    field: `sDisc${index + 1}`,
    label: `SDisc${index + 1}`,
}))

function SalesOrders () {
    const navigate = useNavigate()
    const { pathname } = useLocation()

    const [selectedSalesOrderId, setSelectedSalesOrderId] = useState(null)
    const [salesOrdersView, setSalesOrdersView] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState(null)
    const [statusNames, setStatusNames] = useState({})
    const [salesOrdersItemsView, setSalesOrdersItemsView] = useState([])
    const [detailsLoading, setDetailsLoading] = useState(false)
    const [detailsError, setDetailsError] = useState(null)
    const [itemNames, setItemNames] = useState({})
    const [customers, setCustomers] = useState([])
    const [customersLoading, setCustomersLoading] = useState(true)
    const [customersError, setCustomersError] = useState(null)
    const [customerReloadKey, setCustomerReloadKey] = useState(0)
    const [customerId, setCustomerId] = useState(null)
    const [sortField, setSortField] = useState("id")
    const [sortDirection, setSortDirection] = useState("desc")
    const [orderStatusId, setOrderStatusId] = useState("")
    const [orderStatuses, setOrderStatuses] = useState([])
    const [statusesLoading, setStatusesLoading] = useState(true)
    const [statusesError, setStatusesError] = useState(null)
    const [statusReloadKey, setStatusReloadKey] = useState(0)
    const [mainTableMaxHeight, setMainTableMaxHeight] = useState(50)

    const selectedSalesOrder = salesOrdersView.find(order => order.id === selectedSalesOrderId)
    const filteredSalesOrders = salesOrdersView.filter(order =>
        (customerId === null || order.customerId === customerId)
        && (orderStatusId === "" || order.orderStatusId === Number(orderStatusId)))
    const displayedSalesOrders = [...filteredSalesOrders].sort((first, second) => {
        const comparison = sortField === "orderDate"
            ? first.orderDate.localeCompare(second.orderDate) || first.id - second.id
            : first.id - second.id
        return sortDirection === "asc" ? comparison : -comparison
    })

    useEffect(() => {
        let active = true
        invoke("get_all_customers")
            .then(result => {
                if (active) setCustomers(result.map(({ id, companyName }) => ({ id, companyName })))
            })
            .catch(error => { if (active) setCustomersError(String(error)) })
            .finally(() => { if (active) setCustomersLoading(false) })
        return () => { active = false }
    }, [customerReloadKey])

    useEffect(() => {
        let active = true
        invoke("get_all_order_statuses")
            .then(result => { if (active) setOrderStatuses(result) })
            .catch(error => { if (active) setStatusesError(String(error)) })
            .finally(() => { if (active) setStatusesLoading(false) })
        return () => { active = false }
    }, [statusReloadKey])

    function handleStatusFilter(id) {
        if (id === orderStatusId) return
        setOrderStatusId(id)
        clearSelectedSalesOrder()
    }

    function clearSelectedSalesOrder() {
        setSelectedSalesOrderId(null)
        setSalesOrdersItemsView([])
        setDetailsLoading(false)
        setDetailsError(null)
    }

    function handleCustomerFilter(id) {
        if (id === customerId) return
        setCustomerId(id)
        clearSelectedSalesOrder()
    }

    useEffect(() => {
        let active = true

        async function loadSalesOrders() {
            setLoading(true)
            setError(null)

            try {
                const result = await invoke("get_all_sales_orders")
                if (active) setSalesOrdersView(result)
            } catch (error) {
                if (active) setError(String(error))
            } finally {
                if (active) setLoading(false)
            }
        }

        loadSalesOrders()

        return () => {
            active = false
        }
    }, [])

    // Fetch shared statuses once per id.
    useEffect(() => {
        let active = true
        const statusIds = new Set(salesOrdersView.map(order => order.orderStatusId))

        async function loadStatus(id) {
            try {
                const status = await invoke("get_order_status_by_id", { id })
                if (active) {
                    setStatusNames(prev => ({
                        ...prev,
                        [id]: status?.statusName ?? `Unknown (#${id})`,
                    }))
                }
            } catch {
                if (active) {
                    setStatusNames(prev => ({ ...prev, [id]: `Unavailable (#${id})` }))
                }
            }
        }

        statusIds.forEach(id => loadStatus(id))

        return () => {
            active = false
        }
    }, [salesOrdersView])

    // Load sub table when a sales order is selected
    useEffect(() => {
        if (selectedSalesOrderId === null) return
        let active = true

        async function loadDetails() {
            try {
                const result = await invoke("get_sales_order_details_by_sales_order_id", {
                    salesOrderId: selectedSalesOrderId,
                })
                if (active) setSalesOrdersItemsView(result)
            } catch (error) {
                if (active) setDetailsError(String(error))
            } finally {
                if (active) setDetailsLoading(false)
            }
        }

        loadDetails()

        return () => {
            active = false
        }
    }, [selectedSalesOrderId])

    // Fetch shared item names once per code in the loaded sub table's rows.
    useEffect(() => {
        let active = true
        const itemCodes = new Set(salesOrdersItemsView
            .map(detail => detail.itemCode)
            .filter(code => code != null))

        async function loadItemName(id) {
            try {
                const item = await invoke("get_item_by_id", { id })
                if (active) {
                    setItemNames(prev => ({
                        ...prev,
                        [id]: item?.itemName ?? `Unknown item (#${id})`,
                    }))
                }
            } catch {
                if (active) {
                    setItemNames(prev => ({ ...prev, [id]: `Unavailable item (#${id})` }))
                }
            }
        }

        itemCodes.forEach(id => loadItemName(id))

        return () => {
            active = false
        }
    }, [salesOrdersItemsView])

    function handleSelectSalesOrder(id, clickCount) {
        // A double-click fires two clicks. Keep its second click selected for navigation.
        const nextId = clickCount > 1 ? id : selectedSalesOrderId === id ? null : id
        if (nextId === selectedSalesOrderId) return
        setSelectedSalesOrderId(nextId)
        setSalesOrdersItemsView([])
        setDetailsError(null)
        setDetailsLoading(nextId !== null)
    }

    function handleOpenSalesOrder() {
        if (selectedSalesOrderId === null) return
        navigate(`${pathname.replace(/\/$/, "")}/${selectedSalesOrderId}`)
    }

    return(
        <div className="flex flex-col gap-2 h-full">
            
            {/* Filter Controls */}
            <div className="flex flex-row items-start gap-5 p-2 border border-border-soft rounded-lg bg-background">
                <CustomerCombobox 
                    customers={customers} 
                    loading={customersLoading}
                    disabled={customersLoading || customersError !== null} 
                    onSelect={handleCustomerFilter} 
                />

                {/* Sorters */}
                <div className="flex flex-row flex-wrap items-start gap-3">
                    <div className="flex flex-col gap-1">
                        <label htmlFor="sales-order-status" className="text-xs font-semibold">Order status</label>
                        <select id="sales-order-status" value={orderStatusId}
                            disabled={statusesLoading || statusesError !== null}
                            onChange={event => handleStatusFilter(event.target.value)}
                            className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 outline-none focus:ring-2 focus:ring-accent-soft disabled:opacity-50 text-xs">
                            <option value="">{statusesLoading ? "Loading statuses..." : "All"}</option>
                            {orderStatuses.map(status => (
                                <option key={status.id} value={status.id}>{status.statusName}</option>
                            ))}
                        </select>
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="sales-order-sort-field" className="text-xs font-semibold">Sort by</label>
                        <select id="sales-order-sort-field" value={sortField}
                            onChange={event => setSortField(event.target.value)}
                            className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 outline-none focus:ring-2 focus:ring-accent-soft text-xs">
                            <option value="id">Order Number</option>
                            <option value="orderDate">Order Date</option>
                        </select>
                    </div>
                    <div className="flex flex-col gap-1">
                        <label htmlFor="sales-order-sort-direction" className="text-xs font-semibold">Sort direction</label>
                        <select id="sales-order-sort-direction" value={sortDirection}
                            onChange={event => setSortDirection(event.target.value)}
                            className="h-9 rounded-lg border border-border-soft bg-background px-3 py-2 outline-none focus:ring-2 focus:ring-accent-soft text-xs">
                            <option value="asc">Ascending</option>
                            <option value="desc">Descending</option>
                        </select>
                    </div>
                </div>
                            
                {/* Table UI Control */}
                <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                        <label htmlFor="sales-order-table-height" className="font-semibold text-xs">Table Height</label>
                        <span>{mainTableMaxHeight}</span>
                    </div>
                    <input id="sales-order-table-height" type="range" min={25} max={100} step={1}
                        value={mainTableMaxHeight}
                        onChange={event => setMainTableMaxHeight(Number(event.target.value))}
                        className="h-9 cursor-pointer accent-accent" />
                </div>

                {statusesError && <div>
                    <p role="alert" className="text-sm text-red-700">Status filter unavailable: {statusesError}</p>
                    <button type="button" onClick={() => {
                        setStatusesLoading(true)
                        setStatusesError(null)
                        setStatusReloadKey(key => key + 1)
                    }} className="mt-1 cursor-pointer rounded border border-border-soft px-2 py-1 text-sm hover:bg-accent-soft">
                        Retry status filter
                    </button>
                </div>}

                {customersError && <div>
                    <p role="alert" className="text-sm text-red-700">Customer search unavailable: {customersError}</p>
                    <button type="button" onClick={() => {
                        setCustomersLoading(true)
                        setCustomersError(null)
                        setCustomerReloadKey(key => key + 1)
                    }} className="mt-1 cursor-pointer rounded border border-border-soft px-2 py-1 text-sm hover:bg-accent-soft">
                        Retry customer search
                    </button>
                </div>}
            </div>
            
            {/* Actions */}
            <div className="flex flex-row items-start gap-5 border border-border-soft rounded-lg bg-background">
                <div className="relative group rounded-l-lg hover:bg-background-darker">
                    <button type="button" aria-label="Add New Sales Order" onClick={() => navigate("/orders/sales_orders/new")}
                        className="flex items-center justify-center w-10 h-10 cursor-pointer">
                        <Plus size={25} aria-hidden="true" />
                    </button>
                    <Tooltip text="Add New Sales Order" />
                </div>
            </div>

            {/* Main Table */}
            <div className="min-h-0 overflow-auto rounded-lg border border-border-soft">
                <div className="w-full" style={{ maxHeight: `calc(var(--spacing, 0.25rem) * ${mainTableMaxHeight})` }}>
                    <table aria-label="Sales orders" className="min-w-full">

                        <thead className="sticky top-0 z-10  border">
                            <tr>
                                <th className="sticky left-0 top-0 z-10 ">Order Number</th>
                                <th>Order Date</th>
                                <th>Customer ID</th>
                                <th>Order Status</th>
                                <th>Total</th>
                                <th>Salesman ID</th>
                                <th>PO Number</th>
                                <th>Term Code</th>
                                <th>Shipper ID</th>
                                <th>User ID</th>
                                <th>Employee ID</th>
                                <th>Remarks</th>
                                <th>Notes</th>
                            </tr>
                        </thead>

                        <tbody>
                            {loading && (
                                <tr>
                                    <td colSpan={13} role="status">Loading sales orders...</td>
                                </tr>
                            )}
                            {error && (
                                <tr className="bg-red-200">
                                    <td colSpan={13} role="alert">DB Error: {error}</td>
                                </tr>
                            )}
                            {!loading && !error && filteredSalesOrders.length === 0 && (
                                <tr>
                                    <td colSpan={13}>{orderStatusId !== "" ? "No sales orders match the selected filters." : customerId === null ? "No sales orders found." : "No sales orders found for this customer."}</td>
                                </tr>
                            )}
                            {displayedSalesOrders.map((so, index) => (
                                <tr 
                                    key={so.id} 
                                    onClick={event => handleSelectSalesOrder(so.id, event.detail)}
                                    onDoubleClick={handleOpenSalesOrder}
                                    className={`
                                        ${ selectedSalesOrderId === so.id
                                            ? "bg-yellow-200"
                                            : index % 2 === 0
                                                ? "bg-background"
                                                : "bg-background-light"
                                        }
                                        hover:bg-accent-soft transition cursor-pointer
                                    `}
                                >
                                    <td className="sticky left-0 z-5">{so.id}</td>
                                    <td>{so.orderDate}</td>
                                    <td>{so.customerId ?? "-"}</td>
                                    <td>
                                        <StatusLabelV2 statusName={statusNames[so.orderStatusId] ?? "Loading..."} />
                                    </td>
                                    <td>{so.total.toFixed(2)}</td>
                                    <td>{so.salesman ?? "-"}</td>
                                    <td>{so.poNumber ?? "-"}</td>
                                    <td>{so.termCode ?? "-"}</td>
                                    <td>{so.shipperId ?? "-"}</td>
                                    <td>{so.user ?? "-"}</td>
                                    <td>{so.employeeId ?? "-"}</td>
                                    <td>{so.remarks ?? "-"}</td>
                                    <td>{so.notes ?? "-"}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>    
                </div>
            </div>

            {/* Sub table */}
            <div className="min-h-0 overflow-auto rounded-lg border border-border-soft">
                <div className="min-w-full max-h-[calc(100vh-180px)] ">
                    <table aria-label="Sales order items" className="min-w-full">

                        <thead className="sticky top-0 z-10 border">
                            <tr>
                                <th className="sticky left-0 top-0 z-10 ">Item Name</th>
                                <th>Quantity</th>
                                <th>Unit Price</th>
                                <th>Amount</th>
                                <th>Invoiced</th>
                                <th>Closed</th>
                                {discountColumns.map(column => <th key={column.field}>{column.label}</th>)}
                                <th>Discount Type</th>

                            </tr>
                        </thead>

                        <tbody className="bg-background">
                            {selectedSalesOrderId === null && (
                                <tr>
                                    <td colSpan={17}>Select a sales order to view its items.</td>
                                </tr>
                            )}
                            {selectedSalesOrderId !== null && detailsLoading && (
                                <tr>
                                    <td colSpan={17} role="status">Loading sales order details...</td>
                                </tr>
                            )}
                            {selectedSalesOrderId !== null && detailsError && (
                                <tr className="bg-red-200">
                                    <td colSpan={17} role="alert">DB Error: {detailsError}</td>
                                </tr>
                            )}
                            {selectedSalesOrderId !== null && !detailsLoading && !detailsError && salesOrdersItemsView.length === 0 && (
                                <tr>
                                    <td colSpan={17}>No details found for this sales order.</td>
                                </tr>
                            )}
                            {selectedSalesOrderId !== null && !detailsLoading && !detailsError && salesOrdersItemsView.map((soi, index) => (
                                <tr 
                                    key={soi.id}
                                    className={`
                                        ${ index % 2 === 0
                                                ? ""
                                                : "bg-background-light"
                                        }
                                    `}
                                >
                                    <td className="sticky left-0 z-5 ">
                                        {soi.itemCode == null ? "-" : itemNames[soi.itemCode] ?? "Loading..."}
                                    </td>
                                    <td>{soi.quantity}</td>
                                    <td>{soi.unitPrice.toFixed(2)}</td>
                                    <td>{soi.amount == null ? "-" : soi.amount.toFixed(2)}</td>
                                    <td>{soi.invoiced ?? "-"}</td>
                                    <td><StatusLabelV1 status={soi.isClosed}/></td>
                                    {discountColumns.map(column => <td key={column.field}>{soi[column.field] ?? "-"}</td>)}
                                    <td>{soi.sDiscId}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>    
                </div>
            </div>

            {/* TODO */}
            {selectedSalesOrder && (
                <div>
                    <button
                        className="
                            px-1 py-2 border border-border-soft bg-background cursor-pointer 
                            disabled:opacity-50 
                            disabled:cursor-not-allowed
                        "
                        onClick={() => navigate(`/orders/invoices?salesOrderId=${selectedSalesOrder?.id}`)}
                        disabled={!(selectedSalesOrder?.status?.toLowerCase() === "open")}
                    >
                        Create Invoice
                    </button>
                </div>
            )}
        </div>
    )
}

export default SalesOrders
