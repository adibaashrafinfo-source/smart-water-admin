// Stock and purchase rules. Pure functions; Phase 2 re-implements them server-side.
import { round2 } from "./money";

export interface LandedLineIn { qty: number; supplier_price: number }
export interface LandedCharges { freight: number; customs: number; cnf: number; other: number }
export type LandedMode = "value" | "quantity";
export interface LandedLineOut extends LandedLineIn { goods: number; allocated: number; addon: number; purchase_price: number; total: number }

/**
 * Spread extra charges (freight, customs, C&F, other) over the lines by goods value (default) or quantity.
 * add_on_per_unit = allocated / qty; purchase_price = supplier_price + add_on.
 */
export function landedCost(lines: readonly LandedLineIn[], charges: Partial<LandedCharges>, mode: LandedMode = "value") {
  const extra = round2((charges.freight ?? 0) + (charges.customs ?? 0) + (charges.cnf ?? 0) + (charges.other ?? 0));
  const goods_value = round2(lines.reduce((a, l) => a + l.qty * l.supplier_price, 0));
  const qtyTotal = lines.reduce((a, l) => a + l.qty, 0);
  const out: LandedLineOut[] = lines.map((l) => {
    const goods = round2(l.qty * l.supplier_price);
    const share = mode === "quantity" ? (qtyTotal ? l.qty / qtyTotal : 0) : goods_value ? goods / goods_value : 0;
    const allocated = round2(extra * share);
    const addon = l.qty ? round2(allocated / l.qty) : 0;
    const purchase_price = round2(l.supplier_price + addon);
    return { ...l, goods, allocated, addon, purchase_price, total: round2(l.qty * purchase_price) };
  });
  return { goods_value, extra, total: round2(goods_value + extra), lines: out };
}

/** New average cost after receiving `inQty` at `inCost` onto `onHand` at `currentCost`. Negative on-hand counts as zero. */
export function weightedAverageCost(onHand: number, currentCost: number, inQty: number, inCost: number): number {
  const base = Math.max(0, onHand);
  const qty = base + inQty;
  if (qty <= 0) return round2(inCost);
  return round2((base * currentCost + inQty * inCost) / qty);
}

/** Can `delta` be applied to `onHand`? Stock cannot go below zero unless negative stock is allowed. */
export function stockCheck(onHand: number, delta: number, allowNegative = false) {
  const after = onHand + delta;
  const ok = allowNegative || after >= 0;
  return { ok, after, short: ok ? 0 : -after };
}

/** Stock count sheet: rows whose counted quantity differs from expected become adjustments. */
export function countDifferences(rows: readonly { product_id: string; expected: number; counted: number | null | undefined }[]) {
  return rows
    .filter((r) => r.counted !== null && r.counted !== undefined && Number.isFinite(r.counted) && r.counted !== r.expected)
    .map((r) => ({ product_id: r.product_id, expected: r.expected, counted: r.counted as number, diff: (r.counted as number) - r.expected }));
}

/** PO status after receiving. */
export function receiptStatus(lines: readonly { qty: number; received_qty: number }[], paidInFull: boolean) {
  const all = lines.every((l) => l.received_qty >= l.qty);
  if (!all) return lines.some((l) => l.received_qty > 0) ? "Part received" : null;
  return paidInFull ? "Received, paid" : "Received";
}

/** Whole days from `now` until `date` (negative when past). */
export function daysUntil(date: string | Date, now: Date = new Date()): number {
  const d = new Date(date);
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86400000);
}

/** "BDT 48.6 L" style short lakh figure. */
export function shortLakh(n: number): string {
  if (Math.abs(n) >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  return `${(n / 1e5).toFixed(1)} L`;
}
