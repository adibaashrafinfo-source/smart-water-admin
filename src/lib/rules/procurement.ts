// Pure procurement rules: PO approval limit, import shipment stages, ETA and LC warnings. Shared by the browser demo and the server.
import { round2 } from "./money";

/** A purchase order above this amount (goods value, BDT) needs an admin's approval. Editable in Settings. */
export const DEFAULT_PO_APPROVAL_LIMIT = 50000;

export const poNeedsApproval = (amount: number, limit: number = DEFAULT_PO_APPROVAL_LIMIT) => amount > limit;

export const SHIPMENT_STAGES = ["LC opened", "Shipped", "Arrived at port", "Customs clearing", "Released", "Delivered"] as const;
export type ShipmentStage = (typeof SHIPMENT_STAGES)[number];

export const stageIndex = (s: string) => SHIPMENT_STAGES.indexOf(s as ShipmentStage);

export function nextStage(s: ShipmentStage): ShipmentStage | null {
  const i = stageIndex(s);
  return i >= 0 && i < SHIPMENT_STAGES.length - 1 ? SHIPMENT_STAGES[i + 1]! : null;
}

export interface ShipmentCharges { freight: number; duty: number; vat_ait: number; cnf: number; transport: number; other: number }
export const EMPTY_SHIPMENT_CHARGES: ShipmentCharges = { freight: 0, duty: 0, vat_ait: 0, cnf: 0, transport: 0, other: 0 };

export const shipmentCostTotal = (c: Partial<ShipmentCharges>) =>
  round2((c.freight ?? 0) + (c.duty ?? 0) + (c.vat_ait ?? 0) + (c.cnf ?? 0) + (c.transport ?? 0) + (c.other ?? 0));

/** Shipment charges in the four buckets the landed-cost calculation uses (freight, customs, C&F, other). */
export function toPoCharges(c: Partial<ShipmentCharges>) {
  return { freight: c.freight ?? 0, customs: round2((c.duty ?? 0) + (c.vat_ait ?? 0)), cnf: c.cnf ?? 0, other: round2((c.transport ?? 0) + (c.other ?? 0)) };
}

const DAY = 86400000;
/** Whole calendar days from today to the date (negative = days ago). */
const dayDiff = (iso: string, now: Date) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
};

/** done = delivered; late = ETA passed; soon = within 7 days; ok otherwise (or no ETA). */
export function etaFlag(s: { eta?: string | undefined; stage: string }, now: Date = new Date()): { flag: "done" | "late" | "soon" | "ok"; days?: number } {
  if (s.stage === "Delivered") return { flag: "done" };
  if (!s.eta) return { flag: "ok" };
  const d = dayDiff(s.eta, now);
  return { flag: d < 0 ? "late" : d <= 7 ? "soon" : "ok", days: d };
}

/** The LC must be used before it expires: warn 15 days before while the goods have not shipped, expired after. */
export function lcFlag(s: { lc_expiry?: string | undefined; stage: string }, now: Date = new Date()): { flag: "none" | "ok" | "warn" | "expired"; days?: number } {
  if (!s.lc_expiry) return { flag: "none" };
  if (stageIndex(s.stage) >= stageIndex("Shipped")) return { flag: "ok" };
  const d = dayDiff(s.lc_expiry, now);
  return { flag: d < 0 ? "expired" : d <= 15 ? "warn" : "ok", days: d };
}

/** The PO status that matches a shipment stage (the PO tracker follows the shipment). null = leave the PO alone. */
export function poStatusForStage(stage: ShipmentStage): "PO raised" | "Shipped" | "At customs" | null {
  switch (stage) {
    case "LC opened": return "PO raised";
    case "Shipped": case "Arrived at port": return "Shipped";
    case "Customs clearing": case "Released": return "At customs";
    default: return null;
  }
}
