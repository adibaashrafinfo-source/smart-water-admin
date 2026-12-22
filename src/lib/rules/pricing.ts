// Pricing and product rules. Pure functions; Phase 2 re-implements them server-side.
import { round2 } from "./money";

/** (sale - purchase) / sale * 100, one decimal. 0 when sale is 0. */
export function marginPct(sale: number, purchase: number): number {
  if (!sale) return 0;
  return Math.round(((sale - purchase) / sale) * 1000) / 10;
}

export const profitPerUnit = (sale: number, purchase: number) => round2(sale - purchase);

/** Landed purchase price = supplier price + landed add-on per unit. */
export const landedPurchasePrice = (supplierPrice: number, addOn: number) => round2(supplierPrice + addOn);

export const LOW_MARGIN = 15;
export const isLowMargin = (pct: number) => pct < LOW_MARGIN;

export type StockStatus = "Healthy" | "Low" | "Reorder now" | "Out of stock";
/** Reorder now: total <= 50% of reorder level; Low: total <= reorder level; else Healthy. */
export function stockStatus(total: number, reorderLevel: number): StockStatus {
  if (total <= 0) return "Out of stock";
  if (reorderLevel > 0 && total <= reorderLevel * 0.5) return "Reorder now";
  if (reorderLevel > 0 && total <= reorderLevel) return "Low";
  return "Healthy";
}

/** Bulk price change: percent or fixed BDT, rounded to whole taka. Never below 0. */
export function raisePrice(old: number, mode: "percent" | "amount", value: number): number {
  const next = mode === "percent" ? old * (1 + value / 100) : old + value;
  return Math.max(0, Math.round(next));
}

export interface ImportRow {
  sku?: string; name?: string; category?: string; brand?: string; unit?: string;
  purchase_price?: string | number; retail?: string | number; dealer?: string | number; project?: string | number;
  opening_dhaka?: string | number; opening_chattogram?: string | number; reorder_level?: string | number;
}

const num = (v: unknown) => (v === undefined || v === null || v === "" ? NaN : Number(String(v).replace(/,/g, "")));

/** Validation errors for one import row (empty array = valid). */
export function importRowErrors(row: ImportRow, existingSkus: readonly string[], categories: readonly string[]): string[] {
  const e: string[] = [];
  if (!row.name?.toString().trim()) e.push("Name is required");
  if (!row.sku?.toString().trim()) e.push("SKU is required");
  else if (existingSkus.includes(row.sku.toString().trim().toUpperCase())) e.push("SKU already exists");
  if (row.category && !categories.some((c) => c.toLowerCase() === String(row.category).toLowerCase())) e.push("Unknown category");
  const retail = num(row.retail);
  if (!Number.isFinite(retail) || retail <= 0) e.push("Retail price must be a positive number");
  for (const k of ["purchase_price", "dealer", "project", "opening_dhaka", "opening_chattogram", "reorder_level"] as const) {
    const v = row[k];
    if (v !== undefined && v !== "" && (!Number.isFinite(num(v)) || num(v) < 0)) e.push(`${k.replace(/_/g, " ")} must be a number`);
  }
  return e;
}

/** Suggest a SKU from the name: "8\" RO membrane 8040" -> "RO-MEMBRANE-8040". */
export function suggestSku(name: string): string {
  return name.toUpperCase().replace(/["']/g, "").replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").replace(/^\d+-/, "").slice(0, 20);
}
