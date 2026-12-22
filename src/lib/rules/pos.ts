// POS rules. Pure functions; Phase 2 re-implements them server-side.
import { round2 } from "./money";

export interface PosLineIn { qty: number; price: number; cost?: number | undefined }
export interface PosTotals {
  subtotal: number; discount: number; taxable: number; vat: number; total: number;
  /** Only meaningful when every line carries a cost. */
  profit: number; profit_pct: number;
}

/**
 * Bill totals. Discount is an amount taken off the subtotal before VAT.
 * VAT = taxable × rate%, rounded to whole taka. Profit = taxable − cost of goods; % of taxable.
 */
export function posTotals(lines: readonly PosLineIn[], discount = 0, vatRate = 15): PosTotals {
  const subtotal = round2(lines.reduce((a, l) => a + l.qty * l.price, 0));
  const d = Math.min(Math.max(0, round2(discount)), subtotal);
  const taxable = round2(subtotal - d);
  const vat = Math.round((taxable * vatRate) / 100);
  const total = round2(taxable + vat);
  const cost = round2(lines.reduce((a, l) => a + l.qty * (l.cost ?? 0), 0));
  const profit = round2(taxable - cost);
  const profit_pct = taxable ? Math.round((profit / taxable) * 1000) / 10 : 0;
  return { subtotal, discount: d, taxable, vat, total, profit, profit_pct };
}

/** A sale price may not go below the product's minimum price unless the user may override it. */
export function priceFloor(price: number, minPrice: number | undefined, canOverride: boolean) {
  const floor = minPrice ?? 0;
  const ok = canOverride || price >= floor;
  return { ok, floor };
}

export type PayStatus = "PAID" | "PARTIAL" | "DUE";
export function payStatus(total: number, paid: number): PayStatus {
  if (paid >= total - 0.005) return "PAID";
  return paid > 0 ? "PARTIAL" : "DUE";
}

/** Checkout payment rules. Returns an error message or null. */
export function paymentError(input: { total: number; paid: number; walkIn: boolean; creditLimit?: number | undefined; currentDue?: number | undefined }): string | null {
  const { total, paid, walkIn } = input;
  if (paid < 0) return "Payment amounts cannot be negative.";
  if (paid > total + 0.005) return "Payment is more than the bill total.";
  const due = round2(total - paid);
  if (due <= 0) return null;
  if (walkIn) return "Walk-in customers must pay in full.";
  const limit = input.creditLimit ?? 0;
  const after = round2((input.currentDue ?? 0) + due);
  if (limit > 0 && after > limit) return `Credit limit exceeded: due would be ${after} against a limit of ${limit}.`;
  return null;
}

/** Last 10 digits of a mobile number, so 01711-223344, +8801711223344 and 8801711223344 match. Empty when there are fewer than 7 digits. */
export function phoneKey(phone?: string | null): string {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length < 7 ? "" : d.slice(-10);
}

/** Next due date for a credit sale: given date if valid, else today + days. */
export function dueDateOrDefault(given: string | undefined, days = 7, now: Date = new Date()): string {
  if (given && /^\d{4}-\d{2}-\d{2}$/.test(given)) return given;
  const d = new Date(now.getTime() + days * 86400000);
  return d.toISOString().slice(0, 10);
}

/** Whole days from today (date only) to a YYYY-MM-DD date. Negative = overdue. */
export function daysToDue(due: string, now: Date = new Date()): number {
  const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = due.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - a) / 86400000);
}

/** VAT percent a user typed at the till: 0 to 100. */
export function vatRateError(rate: unknown): string | null {
  const r = Number(rate);
  return Number.isFinite(r) && r >= 0 && r <= 100 ? null : "VAT must be between 0 and 100 percent.";
}
