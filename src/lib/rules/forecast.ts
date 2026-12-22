// Reorder forecast. Pure, explainable formula (no outside service in Phase 1).

export interface ForecastInput {
  onHand: number;
  /** Units that left through sales or project issues in the window (positive number). */
  soldInWindow: number;
  windowDays: number;
  /** Open purchase quantity not yet received. */
  incoming: number;
  /** Days from order to receipt, from purchase history or supplier type. */
  leadTimeDays: number;
  reorderLevel: number;
  /** Days of demand to cover after the stock arrives. */
  coverDays?: number;
}
export type Risk = "Out of stock" | "High" | "Medium" | "Low";
export interface ForecastResult {
  avg_daily: number; days_cover: number | null; stockout_in_days: number | null; safety_stock: number;
  reorder_point: number; risk: Risk; recommended_qty: number;
}

/**
 * avg_daily = sold / window. safety = 50% of lead-time demand. reorder_point = max(reorder level, lead-time demand + safety).
 * Risk: nothing on hand or coming → Out of stock; runs out before a new order can land → High; at or below the reorder point → Medium; else Low.
 * Recommended = (reorder_point + cover-days demand) − on hand − incoming, at least up to 2× reorder level when at/below it. Whole units.
 */
export function forecastReorder(i: ForecastInput): ForecastResult {
  const cover = i.coverDays ?? 30;
  const avg = i.windowDays > 0 ? Math.max(0, i.soldInWindow) / i.windowDays : 0;
  const leadDemand = avg * i.leadTimeDays;
  const safety = Math.ceil(leadDemand * 0.5);
  const reorderPoint = Math.max(i.reorderLevel, Math.ceil(leadDemand + safety));
  const available = i.onHand + i.incoming;
  const daysCover = avg > 0 ? Math.floor(Math.max(0, i.onHand) / avg) : null;
  const stockout = avg > 0 ? Math.floor(Math.max(0, available) / avg) : null;
  let risk: Risk;
  if (i.onHand <= 0 && i.incoming <= 0) risk = "Out of stock";
  else if (stockout !== null && stockout < i.leadTimeDays) risk = "High";
  else if (available <= reorderPoint) risk = "Medium";
  else risk = "Low";
  let target = reorderPoint + Math.ceil(avg * cover);
  if (available <= i.reorderLevel) target = Math.max(target, i.reorderLevel * 2);
  const rec = risk === "Low" ? 0 : Math.max(0, Math.ceil(target - available));
  return { avg_daily: Math.round(avg * 100) / 100, days_cover: daysCover, stockout_in_days: stockout, safety_stock: safety, reorder_point: reorderPoint, risk, recommended_qty: rec };
}
