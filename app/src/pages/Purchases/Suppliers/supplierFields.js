export const supplierFields = [
    { name: "supplierName", label: "Supplier Name", length: 255, required: true, wide: true },
    { name: "tin", label: "TIN", length: 20 },
    { name: "contactName", label: "Contact Name", length: 100 },
    { name: "contactTitle", label: "Contact Title", length: 50 },
    { name: "phone", label: "Phone", length: 30 },
    { name: "address", label: "Address", length: 255, wide: true },
    { name: "fax", label: "Fax", length: 20 },
    { name: "city", label: "City", length: 50 },
    { name: "province", label: "Province", length: 50 },
    { name: "zipCode", label: "Zip Code", length: 4 },
    { name: "balance", label: "Balance", numeric: true },
    { name: "purchaseBalance", label: "Purchase Balance", numeric: true },
    { name: "credit", label: "Credit", numeric: true },
]

export const supplierToForm = supplier => Object.fromEntries(supplierFields.map(field => [field.name, String(supplier?.[field.name] ?? "")]))

export function supplierPayload(form) {
    if (!form.supplierName.trim()) throw new Error("Enter a supplier name.")
    return Object.fromEntries(supplierFields.map(field => {
        const value = form[field.name].trim()
        if (!field.numeric) return [field.name, value || null]
        const number = value === "" ? 0 : Number(value)
        if (!Number.isFinite(number)) throw new Error(`Enter a valid ${field.label.toLowerCase()}.`)
        return [field.name, number]
    }))
}
