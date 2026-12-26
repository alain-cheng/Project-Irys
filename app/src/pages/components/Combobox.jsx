import { useId, useRef, useState } from "react"
import { ChevronDown, X } from "lucide-react"

const defaultId = entry => entry.id
const defaultName = entry => entry.name

/**
 * Searchable, typing-accessible selector showing Name (#ID) suggestions.
 * Keep value in parent state: only a matched/selected ID or null is emitted;
 * 
 * use onValidityChange to block saving unrecognized text (empty is valid).
 *
 * @param {Object} props
 * @param {Object[]} [props.entries=[]] Available records; defaults to objects with id and name fields.
 * @param {number|string|null} [props.value=null] Controlled selected ID. Null clears it.
 * @param {function(number|string|null): void} props.onChange Updates the parent ID; receives null for cleared or unmatched text.
 * @param {function(boolean): void} [props.onValidityChange] Reports whether typed text is empty or matches a unique record, or a selection was accepted.
 * @param {function(Object): (number|string)} [props.getOptionId] Extracts a unique ID; defaults to entry.id. Match the type used by value.
 * @param {function(Object): string} [props.getOptionName] Extracts the searchable display name; defaults to entry.name.
 * @param {function(Object): string} [props.getOptionSearchText] Optional extra searchable text, such as a customer code; does not change the displayed label.
 * @param {string} props.label Accessible input name, also used in button labels and validation messages.
 * @param {string} [props.id] Input ID for an external label; otherwise an ID is generated.
 * @param {string} [props.name] Optional hidden form input name containing the valid selected ID, otherwise empty.
 * @param {boolean} [props.disabled=false] Disables typing, clearing, and selection.
 * @param {boolean} [props.loading=false] Disables interaction and shows a loading placeholder while entries load.
 * @param {boolean} [props.showSelectedLabel=false] Displays Name (#ID) after selection instead of only the ID; onChange still receives the ID.
 */
export default function Combobox({
    entries = [], value = null, onChange, onValidityChange,
    getOptionId = defaultId, getOptionName = defaultName, getOptionSearchText,
    label, name, id: inputId, disabled = false, loading = false, showSelectedLabel = false,
}) {
    const generatedId = useId()
    const id = inputId ?? generatedId
    const input = useRef(null)
    const [draft, setDraft] = useState(null)
    const [open, setOpen] = useState(false)
    const [activeIndex, setActiveIndex] = useState(-1)
    const optionLabel = entry => `${getOptionName(entry) || "Unnamed entry"} (#${getOptionId(entry)})`
    const selectedEntry = entries.find(entry => getOptionId(entry) === value)
    const currentDraft = draft?.value === value ? draft : null
    const selectedDisplay = showSelectedLabel && selectedEntry ? optionLabel(selectedEntry) : String(value ?? "")
    const query = currentDraft?.query ?? selectedDisplay
    const valid = (currentDraft?.valid ?? true)
        && (value === null || entries.some(entry => getOptionId(entry) === value))
    const matches = currentDraft
        ? entries.filter(entry => `${optionLabel(entry)} ${getOptionSearchText?.(entry) ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()))
        : entries
    const expanded = open && !disabled && !loading

    function accept(entry) {
        const nextValue = getOptionId(entry)
        setDraft(null)
        onChange(nextValue)
        onValidityChange?.(true)
        setOpen(false)
        setActiveIndex(-1)
    }

    function changeQuery(text) {
        const normalized = text.trim().toLowerCase()
        const byId = entries.find(entry => String(getOptionId(entry)) === normalized)
        const byName = entries.filter(entry => String(getOptionName(entry) ?? "").trim().toLowerCase() === normalized
            || (showSelectedLabel && optionLabel(entry).toLowerCase() === normalized))
        const exact = normalized ? byId ?? (byName.length === 1 ? byName[0] : null) : null
        const nextValue = exact ? getOptionId(exact) : null
        const nextValid = !normalized || exact !== null
        setDraft({ value: nextValue, query: text, valid: nextValid })
        onChange(nextValue)
        onValidityChange?.(nextValid)
        setActiveIndex(-1)
        setOpen(true)
    }

    function handleKeyDown(event) {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            setOpen(true)
            const step = event.key === "ArrowDown" ? 1 : -1
            setActiveIndex(index => !matches.length ? -1 : !expanded || index < 0
                ? (step === 1 ? 0 : matches.length - 1)
                : (index + step + matches.length) % matches.length)
        } else if (event.key === "Enter") {
            event.preventDefault()
            const entry = expanded && activeIndex >= 0 ? matches[activeIndex]
                : matches.length === 1 ? matches[0] : null
            if (entry) accept(entry)
            else setOpen(false)
        } else if (event.key === "Escape") {
            event.preventDefault()
            setOpen(false)
            setActiveIndex(-1)
        }
    }

    return (
        <div className="relative min-w-0">
            {name && <input type="hidden" name={name} value={valid ? value ?? "" : ""} />}
            <div className="flex items-center rounded border border-border-soft bg-background focus-within:ring-2 focus-within:ring-accent-soft">
                <input ref={input} id={id} type="text" role="combobox" aria-label={label}
                    aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={expanded}
                    aria-controls={`${id}-options`} aria-busy={loading} aria-invalid={!disabled && !loading && !valid}
                    aria-describedby={!disabled && !loading && !valid ? `${id}-error` : undefined}
                    aria-activedescendant={expanded && matches[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
                    value={query} disabled={disabled || loading} autoComplete="off"
                    placeholder={loading ? "Loading..." : "Search by name or ID"}
                    onChange={event => changeQuery(event.target.value)} onKeyDown={handleKeyDown}
                    onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
                    onBlur={() => {
                        setOpen(false)
                        setActiveIndex(-1)
                        if (valid) setDraft(null)
                    }}
                    className="w-full min-w-0 bg-transparent px-2 py-1 outline-none disabled:opacity-50" />
                {(query || value !== null) && <button type="button" aria-label={`Clear ${label}`}
                    disabled={disabled || loading} onClick={() => { changeQuery(""); input.current?.focus() }}
                    className="cursor-pointer rounded p-1 hover:bg-accent-soft">
                    <X size={14} aria-hidden="true" />
                </button>}
                <button type="button" aria-label={`Show ${label} options`} disabled={disabled || loading}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => { input.current?.focus(); setOpen(!expanded) }}
                    className="cursor-pointer rounded p-1 hover:bg-accent-soft">
                    <ChevronDown size={16} aria-hidden="true" />
                </button>
            </div>
            {expanded && <ul id={`${id}-options`} role="listbox" aria-label={`${label} options`}
                className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded border border-border-soft bg-background py-1 shadow-md">
                {matches.length ? matches.map((entry, index) => (
                    <li id={`${id}-option-${index}`} key={getOptionId(entry)} role="option"
                        aria-selected={getOptionId(entry) === value}
                        ref={node => { if (index === activeIndex) node?.scrollIntoView?.({ block: "nearest" }) }}
                        onMouseDown={event => event.preventDefault()}
                        onMouseEnter={() => setActiveIndex(index)} onClick={() => accept(entry)}
                        className={`cursor-pointer px-2 py-1 ${index === activeIndex ? "bg-accent-soft" : "hover:bg-accent-soft"}`}>
                        {optionLabel(entry)}
                    </li>
                )) : <li role="presentation" className="px-2 py-1 text-sm">No matching entries.</li>}
            </ul>}
            {!disabled && !loading && !valid && <p id={`${id}-error`} className="text-xs text-red-700">
                Choose an existing {label.toLowerCase()} or clear the field.
            </p>}
        </div>
    )
}
