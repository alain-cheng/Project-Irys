
import { X } from "lucide-react"
import { useEffect, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import Combobox from "../../../components/Combobox"

const initialFormData = {
    companyName: "",
    contactName: "",
    contactTitle: "",
    address: "",
    city: "",
    province: "",
    zipCode: "",
    phone: "",
    fax: "",
    tin: "",
    creditLimit: "",
    employeeId: null,
    areaCode: null,
    customerCode: "",
    customerArea: "",
    customerAgent: "",
    agentName: "",
    customerType: "",
    smCode: "",
    term: "",
    termCode: "",
    pType: "",
    remarks: "",
}

const fields = [
    { name: "companyName", label: "Company Name", type: "text" },
    { name: "contactName", label: "Contact Name", type: "text" },
    { name: "contactTitle", label: "Contact Title", type: "text" },
    { name: "address", label: "Address", type: "text" },
    { name: "city", label: "City", type: "text" },
    { name: "province", label: "Province", type: "text" },
    { name: "zipCode", label: "Zip Code", type: "text", placeholder: "1234" },
    { name: "phone", label: "Phone", type: "text" },
    { name: "fax", label: "FAX", type: "text" },
    { name: "tin", label: "TIN", type: "text", description: "Taxpayer Identification Number" },
    { name: "creditLimit", label: "Credit Limit", type: "number", placeholder: "0.00", step: "any" },
    { name: "employeeId", label: "Employee ID", type: "number" },
    { name: "areaCode", label: "Area Code", type: "number" },
    { name: "customerCode", label: "Customer Code", type: "text" },
    { name: "customerArea", label: "Customer Area", type: "text" },
    { name: "customerAgent", label: "Customer Agent", type: "text" },
    { name: "agentName", label: "Agent Name", type: "text" },
    { name: "customerType", label: "Customer Type", type: "text" },
    { name: "smCode", label: "SM Code", type: "text" },
    { name: "term", label: "Term", type: "text" },
    { name: "termCode", label: "Term Code", type: "text" },
    { name: "pType", label: "P Type", type: "text" },
]

/**
 * A modal form for creating a new customer data entry.
 *
 * @returns {JSX.Element | null} Customer data creation form
 */
function CustomerDataEntry({ isOpen, onClose, onSubmit, isSaving }) {
    const [formData, setFormData] = useState(initialFormData)
    const [referenceOptions, setReferenceOptions] = useState(null)
    const [referenceError, setReferenceError] = useState(null)
    const [referenceReloadKey, setReferenceReloadKey] = useState(0)
    const [referenceValidity, setReferenceValidity] = useState({ employeeId: true, areaCode: true })

    useEffect(() => {
        if (!isOpen) return
        let active = true
        Promise.all([
            invoke("get_employee_options", { forCreation: true }),
            invoke("get_customer_area_options", { forCreation: true }),
        ])
            .then(([employees, areas]) => { if (active) setReferenceOptions({ employees, areas }) })
            .catch(error => { if (active) setReferenceError(String(error)) })
        return () => { active = false }
    }, [isOpen, referenceReloadKey])

    const referencesValid = referenceOptions !== null && !referenceError
        && referenceValidity.employeeId && referenceValidity.areaCode
        && (formData.employeeId === null || referenceOptions.employees.some(entry => entry.id === formData.employeeId))
        && (formData.areaCode === null || referenceOptions.areas.some(entry => entry.id === formData.areaCode))

    if (!isOpen) return null

    function handleClose() {
        setReferenceOptions(null)
        setReferenceError(null)
        setReferenceValidity({ employeeId: true, areaCode: true })
        onClose()
    }

    function handleChange(e) {
        const { name, value } = e.target

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }))
    }

    async function handleSubmit(e) {
        e.preventDefault()
        if (!referencesValid || isSaving) return

        const optionalStringFields = [
            "companyName",
            "contactName",
            "contactTitle",
            "address",
            "city",
            "province",
            "zipCode",
            "phone",
            "fax",
            "tin",
            "customerCode",
            "customerArea",
            "customerAgent",
            "agentName",
            "customerType",
            "smCode",
            "term",
            "termCode",
            "pType",
            "remarks",
        ]

        const newCustomer = {
            ...formData,
            ...Object.fromEntries(
                optionalStringFields.map((field) => [
                    field,
                    formData[field].trim() || null,
                ])
            ),
            creditLimit:
                formData.creditLimit.trim() === ""
                    ? 0
                    : Number(formData.creditLimit),
            employeeId: formData.employeeId,
            areaCode: formData.areaCode,
        }

        const createdCustomer = await onSubmit(newCustomer)
        
        if (createdCustomer) {
            setFormData(initialFormData)
            setReferenceValidity({ employeeId: true, areaCode: true })
        }
    }

    return (
        <div className="fixed flex items-center justify-center inset-0 bg-black/40 z-1000 w-full h-full">
            <div className="flex flex-col gap-2 px-2 py-2 w-200 max-h-[80vh] overflow-hidden rounded-lg bg-background">
                <div className="flex justify-between">
                    <h2 className="text-accent-strong">Add Customer</h2>

                    <button
                        type="button"
                        className="px-1 py-1 rounded-full hover:bg-gray-100 cursor-pointer"
                        onClick={handleClose}
                    >
                        <X />
                    </button>
                </div>

                <hr className="border-gray-200" />

                <form
                    id="customer-form"
                    className="flex flex-col px-2 gap-3 overflow-y-auto"
                    onSubmit={handleSubmit}
                >
                    {referenceError && <div>
                        <p role="alert" className="text-sm text-red-700">Unable to load employee and area choices: {referenceError}</p>
                        <button type="button" onClick={() => {
                            setReferenceOptions(null)
                            setReferenceError(null)
                            setReferenceReloadKey(key => key + 1)
                        }} className="mt-1 rounded border border-border-soft px-2 py-1 hover:bg-accent-soft">
                            Retry choices
                        </button>
                    </div>}
                    {fields.map((field) => (
                        <div className="flex flex-col" key={field.name}>
                            <label
                                htmlFor={field.name}
                                className="font-medium"
                            >
                                {field.label}
                            </label>

                            {field.description && (
                                <span className="text-sm text-gray-500">
                                    {field.description}
                                </span>
                            )}

                            {field.name === "employeeId" || field.name === "areaCode" ? (
                                <Combobox id={field.name} label={field.label} name={field.name}
                                    entries={(field.name === "employeeId" ? referenceOptions?.employees : referenceOptions?.areas) ?? []}
                                    value={formData[field.name]}
                                    loading={referenceOptions === null && !referenceError}
                                    disabled={isSaving || referenceError !== null}
                                    onChange={id => setFormData(prev => ({ ...prev, [field.name]: id }))}
                                    onValidityChange={valid => setReferenceValidity(prev => ({ ...prev, [field.name]: valid }))}
                                />
                            ) : <input
                                id={field.name}
                                name={field.name}
                                className="px-1 py-1 rounded-lg border border-gray-200"
                                type={field.type}
                                placeholder={field.placeholder ?? ""}
                                step={field.step}
                                value={formData[field.name]}
                                onChange={handleChange}
                                min={
                                    field.name === "creditLimit"
                                        ? 0
                                        : undefined
                                }
                            />}
                        </div>
                    ))}

                    <div className="flex flex-col">
                        <label htmlFor="remarks" className="font-medium">
                            Remarks
                        </label>
                        <textarea
                            id="remarks"
                            name="remarks"
                            className="px-1 py-1 rounded-lg border border-gray-200"
                            rows={3}
                            value={formData.remarks}
                            onChange={handleChange}
                        />
                    </div>
                </form>

                <hr className="border-gray-200" />

                <div className="flex px-2 py-2 justify-end gap-2">
                    <button
                        type="button"
                        className="px-2 py-1 border border-accent-strong rounded-lg text-accent-strong hover:bg-yellow-50 cursor-pointer"
                        onClick={handleClose}
                    >
                        Cancel
                    </button>

                    <button
                        form="customer-form"
                        className="px-2 py-1 bg-green-400 hover:bg-green-500 text-white border rounded-lg cursor-pointer"
                        type="submit"
                        disabled={isSaving || !referencesValid}
                    >
                        {isSaving ? "Saving..." : "Add Customer"}
                    </button>
                </div>
            </div>
        </div>
    )
}

export default CustomerDataEntry
