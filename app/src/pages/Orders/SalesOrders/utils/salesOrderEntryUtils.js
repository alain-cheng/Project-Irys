// Integer arithmetic keeps the preview consistent with Rust's decimal rounding.
export function priceCents(value) {
    if (!Number.isFinite(value) || value < 0 || value > 9_000_000_000_000) return null
    const [mantissa, exponent = "0"] = String(value).toLowerCase().split("e")
    const [whole, fraction = ""] = mantissa.split(".")
    const digits = BigInt(whole + fraction)
    const power = Number(exponent) - fraction.length + 2
    if (power >= 0) return digits * 10n ** BigInt(power)
    const divisor = 10n ** BigInt(-power)
    return (digits + divisor / 2n) / divisor
}

export function quantityError(value, allowsFractional) {
    if (!/^\d+(?:\.\d{1,3})?$/.test(value) || Number(value) <= 0 || Number(value) > 1_000_000_000) {
        return "Enter a quantity greater than zero, up to 1,000,000,000, with at most three decimal places."
    }
    if (!allowsFractional && !Number.isInteger(Number(value))) return "This unit requires a whole-number quantity."
    return ""
}

export function lineAmountCents(price, quantity) {
    const cents = priceCents(price)
    if (cents === null || quantityError(quantity, true)) return null
    const [whole, fraction = ""] = quantity.split(".")
    const thousandths = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"))
    return (cents * thousandths + 500n) / 1000n
}

export function formatCents(cents) {
    if (cents === null) return "—"
    return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`
}

export function localToday() {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
}
