// Pure rules for Prompt 11: surveys, quotations, projects, service and templates. Phase 2 re-implements these server-side.

export interface QuoteLineLike { qty: number; price: number }

/** Quotation totals are always computed here, never typed in. VAT is charged on (subtotal − discount). */
export function quotationTotals(lines: QuoteLineLike[], discountPct: number, vatRate: number) {
  const subtotal = Math.round(lines.reduce((a, l) => a + Math.max(0, l.qty) * Math.max(0, l.price), 0));
  const pct = Math.min(100, Math.max(0, discountPct || 0));
  const discount = Math.round((subtotal * pct) / 100);
  const taxable = subtotal - discount;
  const vat = Math.round((taxable * vatRate) / 100);
  return { subtotal, discount_pct: pct, discount, taxable, vat_rate: vatRate, vat, total: taxable + vat };
}

/** Discounts above the limit (default 5%) need Sales Manager approval. */
export const needsDiscountApproval = (discountPct: number, limitPct = 5) => discountPct > limitPct;

export interface SurveyWater { source?: string | undefined; tds?: number | undefined; iron?: number | undefined; application?: string | undefined; capacity?: string | undefined }

/** Recommended system chips: iron > 0.3 adds IRP; TDS > 500 adds RO; seawater adds SWRO; effluent adds ETP/STP. */
export function recommendSystems(w: SurveyWater): string[] {
  const out: string[] = [];
  if ((w.iron ?? 0) > 0.3) out.push("Iron Removal Plant");
  if (w.source === "Seawater") out.push(`SWRO plant${w.capacity ? ` ${w.capacity}` : ""}`);
  else if ((w.tds ?? 0) > 500) out.push(`RO plant${w.capacity ? ` ${w.capacity}` : ""}`);
  if (w.application?.startsWith("Effluent")) out.push("ETP / STP");
  if (out.some((x) => /RO/.test(x))) out.push("Dosing system");
  return out;
}

export interface SurveyLike {
  customer_id?: string | undefined; address?: string | undefined; visit_on?: string | undefined; engineer_id?: string | undefined;
  water_source?: string | undefined; tds?: number | undefined; iron?: number | undefined; ph?: number | undefined;
  application?: string | undefined; capacity?: string | undefined; photos: unknown[];
}
/** Four sections; photos need at least 3 (pump room, tank, installation space). */
export function surveyProgress(s: SurveyLike) {
  const filled = (v: unknown) => v !== undefined && v !== null && v !== "";
  const site = [s.customer_id, s.address, s.visit_on, s.engineer_id].every(filled);
  const water = filled(s.water_source) && filled(s.tds) && filled(s.iron) && filled(s.ph);
  const req = filled(s.application) && filled(s.capacity);
  const need = Math.max(0, 3 - s.photos.length);
  const items = [
    { label: "Site information", done: site }, { label: "Water quality", done: water },
    { label: "Requirement", done: req }, { label: "Photos", done: need === 0, note: need ? `${need} more` : undefined },
  ];
  return { items, done: items.filter((i) => i.done).length, total: 4 };
}

export const PROJECT_STAGES = ["Order confirmed", "Design", "Procurement", "Delivery", "Installation", "Commissioning", "Handover"] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];
/** Percent complete: finished stages out of seven (Handover done = 100%). */
export function projectProgress(stage: string, completed = false) {
  if (completed) return 100;
  const i = PROJECT_STAGES.indexOf(stage as ProjectStage);
  return i < 0 ? 0 : Math.round((i / PROJECT_STAGES.length) * 100);
}
/** Delayed when the delivery date has passed before the Delivery stage is reached. */
export function isDelayed(stage: string, deliveryIso: string | undefined, now: Date, completed = false) {
  if (completed || !deliveryIso) return false;
  return PROJECT_STAGES.indexOf(stage as ProjectStage) < PROJECT_STAGES.indexOf("Installation") && new Date(deliveryIso).getTime() < now.getTime();
}

/** "50% advance, 40% on delivery, 10% after commissioning" → three milestones that add up to the total. */
export function milestonesFromTerms(terms: string, total: number) {
  const parts = [...terms.matchAll(/(\d+(?:\.\d+)?)\s*%\s*([^,;]*)/g)].map((m) => ({ pct: Number(m[1]), label: (m[2] ?? "").trim() }));
  const rows = parts.length && Math.round(parts.reduce((a, p) => a + p.pct, 0)) === 100 ? parts : [{ pct: 50, label: "advance" }, { pct: 40, label: "on delivery" }, { pct: 10, label: "after commissioning" }];
  let left = total;
  return rows.map((p, i) => {
    const amount = i === rows.length - 1 ? left : Math.round((total * p.pct) / 100);
    left -= amount;
    const label = p.label ? p.label[0]!.toUpperCase() + p.label.slice(1) : `Milestone ${i + 1}`;
    return { label: `${label} ${p.pct}%`, pct: p.pct, amount };
  });
}

/** Consumable due date = last changed + replace interval (months). */
export function consumableDue(lastChangedIso: string, everyMonths: number) {
  const d = new Date(lastChangedIso);
  d.setMonth(d.getMonth() + everyMonths);
  return d.toISOString();
}

/** Replace {customer} {quotation_no} … merge fields; unknown fields stay visible. */
export const mergeTemplate = (text: string, fields: Record<string, string | undefined>) => text.replace(/\{(\w+)\}/g, (m, k: string) => fields[k] ?? m);

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Whole days from today until the date (negative = overdue). */
export const daysUntil = (iso: string, now: Date) => Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / 86400000);
