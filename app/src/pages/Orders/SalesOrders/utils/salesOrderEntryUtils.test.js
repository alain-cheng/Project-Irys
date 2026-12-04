import { describe, expect, test } from "vitest"
import { formatCents, lineAmountCents, priceCents, quantityError } from "./salesOrderEntryUtils"

describe("Sales Order entry calculations", () => {
    test("uses half-up currency rounding without floating point accumulation", () => {
        expect(priceCents(1.005)).toBe(101n)
        expect(priceCents(10.125)).toBe(1013n)
        expect(formatCents(lineAmountCents(10.125, "2.5"))).toBe("25.33")
        expect(formatCents(lineAmountCents(0.1, "1.125"))).toBe("0.11")
        expect(priceCents(1e-7)).toBe(0n)
        expect(priceCents(-1)).toBeNull()
        expect(lineAmountCents(1, "")).toBeNull()
    })
    test("allows three-decimal measured quantities while protecting whole items", () => {
        expect(quantityError("2.5", true)).toBe("")
        expect(quantityError("2.000", false)).toBe("")
        expect(quantityError("0.5", false)).toContain("whole-number")
        for (const value of ["", "0", "-1", "0.0001", "Infinity", "1000000001"]) expect(quantityError(value, true)).not.toBe("")
    })
})
