// Prompt 11 mock API: surveys, CRM quotations (builder, approval, versions, public view), projects, service/AMC,
// CRM reports, CRM master data and notification preferences. Same transaction seam as crm.ts.
import { ApiError, type MockUser } from "./model";
import { delay, requireRoles, requireUser, uid } from "./util";
import { read, ctx, isExecOnly, userName, shortName, branchName, type CDB } from "./crm";
import { quotations as opsQuotations, projectJobs } from "./sales-ops";
import { load, transaction } from "./db";
import { projectCosting } from "./project-cost";
import type { InvoiceLine, ProjectCommission, ProjectCost, ProjectJob, ProjectMilestone, Quotation } from "./sales";
import type { CrmEquipment, CrmAmc } from "./seed/crm";
import { round2 } from "@/lib/rules/money";
import { CRM_ACCESS } from "@/lib/rules/roles";
import { commissionAmount, commissionState, percentError, totalPercentError } from "@/lib/rules/commission";
import { LOST_REASONS, SOURCES, STAGES } from "@/lib/rules/crm";
import { quotationTotals, needsDiscountApproval, recommendSystems, surveyProgress, PROJECT_STAGES, projectProgress, isDelayed, milestonesFromTerms, daysUntil } from "@/lib/rules/quotes";

const DAY = 86400000;
const nowIso = () => new Date().toISOString();
const at = (days: number, h = 11, m = 0) => { const d = new Date(Date.now() + days * DAY); d.setHours(h, m, 0, 0); return d.toISOString(); };
const has = (u: MockUser, roles: readonly string[]) => u.roles.some((r) => roles.includes(r));
const canSeeCommission = () => has(requireUser(), ["admin", "accounts"]);
const empName = (db: unknown, id: string) => (db as { hr_employees?: { id: string; full_name: string }[] }).hr_employees?.find((e) => e.id === id)?.full_name ?? "Employee";

// ---------- types ----------
export interface SurveyPhoto { id: string; slot: string; url: string; name: string }
export interface CrmSurvey {
  id: string; number: string; status: "Draft" | "Submitted"; customer_id?: string | undefined; address?: string | undefined; visit_on?: string | undefined; engineer_id?: string | undefined;
  water_source?: string | undefined; tds?: number | undefined; iron?: number | undefined; ph?: number | undefined; hardness?: number | undefined; turbidity?: string | undefined;
  application?: string | undefined; capacity?: string | undefined; hours?: string | undefined; space?: string | undefined; power?: string | undefined; target_on?: string | undefined; notes?: string | undefined;
  photos: SurveyPhoto[]; recommended: string[]; quotation_id?: string | undefined; lead_id?: string | undefined; created_at: string; created_by: string;
}
export interface BrandOption { id: string; label: string; brand: string; price: number; note: string }
export interface QuoteLine { id: string; product_id?: string | undefined; sku?: string | undefined; name: string; description?: string | undefined; brand: string; qty: number; price: number; unit?: string | undefined; options?: BrandOption[] | undefined; selected_option?: string | undefined }
export type QuoteStatus = "Draft" | "Awaiting approval" | "Sent" | "Approved" | "Rejected" | "Expired" | "Superseded";
export interface CrmQuotation {
  id: string; number: string; version: number; customer_id: string; contact?: string | undefined; survey_id?: string | undefined; valid_until: string; owner_id: string; branch_id: string;
  lines: QuoteLine[]; discount_pct: number; vat_rate: number; terms: { delivery: string; payment: string; warranty: string }; status: QuoteStatus;
  discount_ok?: boolean | undefined; approved_by?: string | undefined; token: string; created_at: string; sent_at?: string | undefined; opened_at?: string | undefined; accepted_at?: string | undefined;
  project_id?: string | undefined; order_id?: string | undefined; lost_reason?: string | undefined; is_demo?: boolean | undefined;
}
export type TicketStatus = "Open" | "In progress" | "Waiting parts" | "Resolved" | "Closed";
export interface ServiceTicket { id: string; number: string; customer_id: string; equipment?: string | undefined; issue: string; priority: "High" | "Normal" | "Low"; engineer_id?: string | undefined; status: TicketStatus; notes?: string | undefined; parts: { product_id: string; name: string; qty: number }[]; photos: string[]; created_at: string }
export type AmcContract = CrmAmc;
export interface CrmMaster { lead_sources: string[]; industries: string[]; stages: string[]; lost_reasons: string[]; brands: string[]; terms_templates: { name: string; delivery: string; payment: string; warranty: string }[]; message_templates: { name: string; channels: string; text: string }[] }
export interface NotifyPrefs { in_app: boolean; email: boolean; sms: boolean; whatsapp: boolean }

interface OpsStore {
  crm_surveys?: CrmSurvey[]; crm_quotations?: CrmQuotation[]; crm_tickets?: ServiceTicket[]; crm_master?: CrmMaster; crm_notify?: NotifyPrefs; crm_ops_v?: number;
}
type ODB = CDB & OpsStore;

const DEFAULT_TERMS = { delivery: "35 to 45 days after advance", payment: "50% advance, 40% on delivery, 10% after commissioning", warranty: "12 months on plant, membranes as per brand warranty" };
const DEFAULT_MASTER: CrmMaster = {
  lead_sources: [...SOURCES], industries: ["Pharmaceutical", "Food and beverage", "Textile", "Hotel and resort", "Hospital", "Steel and power", "Residential", "Other"],
  stages: [...STAGES], lost_reasons: [...LOST_REASONS], brands: ["Toray", "Puran", "Hydranautics", "DuPont", "Toshio", "Lewatit", "Smart Water assembled", "Standard"],
  terms_templates: [{ name: "Standard plant", ...DEFAULT_TERMS }, { name: "Spares and consumables", delivery: "Within 3 working days", payment: "100% on delivery", warranty: "As per manufacturer warranty" }],
  message_templates: [
    { name: "Quotation sent", channels: "WhatsApp · SMS · Email", text: "Dear {customer}, your quotation {quotation_no} from Smart Water & Technologies is ready: {link}. Please let us know if you have any questions." },
    { name: "Follow-up after survey", channels: "WhatsApp · Email", text: "Dear {customer}, thank you for the site visit. Our engineer is preparing the recommended system. We will share the quotation shortly." },
    { name: "AMC renewal reminder", channels: "SMS · Email", text: "Dear {customer}, your AMC contract with Smart Water & Technologies is due for renewal. Reply to this message to schedule." },
  ],
};

// ---------- seed ----------
function seedOps(db: ODB) {
  if (db.crm_ops_v === 1) return;
  const pid = (sku: string) => db.products.find((p) => p.sku === sku);
  const line = (name: string, description: string, brand: string, qty: number, price: number, sku?: string, options?: BrandOption[]): QuoteLine => ({ id: uid("ql"), name, description, brand, qty, price, ...(sku && pid(sku) ? { product_id: pid(sku)!.id, sku, unit: pid(sku)!.unit ?? "Piece" } : {}), ...(options ? { options, selected_option: options.find((o) => o.brand === brand)?.id } : {}) });
  const opts: BrandOption[] = [
    { id: "bo-a", label: "Option A", brand: "Puran", price: 520000, note: "In stock" },
    { id: "bo-b", label: "Option B", brand: "Toray", price: 372000, note: "Delivery 3 weeks" },
    { id: "bo-c", label: "Option C", brand: "Hydranautics", price: 460000, note: "Delivery 4 weeks" },
  ];
  const v2Lines = [
    line("Industrial RO plant, 10 m³/hr", "SS skid, control panel", "Smart Water assembled", 1, 1850000),
    line("RO membrane 8040, brackish water", "Alternatives: Puran, Toshio, Hydranautics", "Toray", 6, 62000, "RO-MEM-8040", opts),
    line("FRP pressure vessel 1465", "Standard", "Standard", 3, 48000, "FRP-1465"),
    line("Automatic multiport valve", "Standard", "Standard", 2, 55000, "MPV-2"),
    line("Dosing pump + antiscalant set", "Standard", "Standard", 1, 85000, "DOS-PUMP"),
    line("Installation and commissioning", "", "Smart Water team", 1, 225000),
  ];
  const q = (id: string, number: string, version: number, customer_id: string, owner_id: string, branch_id: string, lines: QuoteLine[], status: QuoteStatus, sent: number | undefined, extra: Partial<CrmQuotation> = {}): CrmQuotation => ({
    id, number, version, customer_id, owner_id, branch_id, lines, discount_pct: 5, vat_rate: 15, terms: { ...DEFAULT_TERMS }, status, token: uid("qt").replace(/^qt-/, ""), created_at: at((sent ?? 0) - 2, 10),
    valid_until: at((sent ?? 0) + 20), ...(sent !== undefined ? { sent_at: at(sent, 16, 10) } : {}), is_demo: true, ...extra,
  });
  db.crm_quotations = [
    q("cq-0148-1", "QT-2026-0148", 1, "cus-greenfield", "u-sm", "br-dhk", v2Lines.map((l) => ({ ...l, id: uid("ql"), price: l.price + (l.name.startsWith("Industrial") ? 100000 : 0) })), "Superseded", -6),
    q("cq-0148-2", "QT-2026-0148", 2, "cus-greenfield", "u-sm", "br-dhk", v2Lines, "Sent", -1, { contact: "Mr. Rahman", opened_at: at(-1, 18, 45), created_at: at(-8, 10), survey_id: "sv-0021" }),
    q("cq-0150-1", "QT-2026-0150", 1, "cus-sunrisebev", "u-sm", "br-dhk", [line("RO + bottling line pre-treatment", "8 m³/hr", "Smart Water assembled", 1, 9800000), line("Installation and commissioning", "", "Smart Water team", 1, 635000)], "Sent", -4, { discount_pct: 0, contact: "Mr. Jamil" }),
    q("cq-0151-1", "QT-2026-0151", 1, "cus-hillview", "u-se", "br-ctg", [line("Pool filtration upgrade", "Sand filter 600 mm + pumps", "Smart Water assembled", 1, 2300000), line("Pool chemicals, first fill", "", "Standard", 1, 135000)], "Sent", -3, { discount_pct: 0 }),
    q("cq-0147-3", "QT-2026-0147", 3, "cus-meghna", "u-sm", "br-dhk", [line("DM plant 5 m³/hr", "Twin bed + mixed bed", "Smart Water assembled", 1, 6200000), line("Installation and commissioning", "", "Smart Water team", 1, 430000)], "Approved", -6, { discount_pct: 3, accepted_at: at(-2, 12) }),
    q("cq-0152-1", "QT-2026-0152", 1, "cus-palmgarden", "u-se", "br-ctg", [line("STP 80 m³/day", "MBBR, civil by customer", "Smart Water assembled", 1, 5400000)], "Awaiting approval", undefined, { discount_pct: 8 }),
    q("cq-0153-1", "QT-2026-0153", 1, "cus-citycare", "u-eng", "br-dhk", [line("UV lamp set", "Replacement", "Standard", 4, 3900, "UV-LAMP-40W")], "Draft", undefined, { discount_pct: 0 }),
    q("cq-0139-1", "QT-2026-0139", 1, "cus-apex", "u-se", "br-ctg", [line("ETP 120 m³/day", "", "Smart Water assembled", 1, 7800000)], "Rejected", -40, { discount_pct: 0, lost_reason: "Price" }),
  ];
  db.crm_surveys = [{
    id: "sv-0021", number: "SV-0021", status: "Submitted", customer_id: "cus-greenfield", address: "Plot 14, BSCIC, Gazipur", visit_on: at(-12).slice(0, 10), engineer_id: "u-eng",
    water_source: "Deep tube-well", tds: 1150, iron: 2.4, ph: 7.2, hardness: 320, turbidity: "Slightly turbid", application: "Pharmaceutical process water", capacity: "10 m³/hr",
    hours: "20", space: "6 m × 4 m", power: "3-phase 415 V", target_on: at(45).slice(0, 10), notes: "Existing 5 m³/hr RO to remain as standby.", photos: [],
    recommended: ["Iron Removal Plant", "RO plant 10 m³/hr", "Dosing system"], quotation_id: "cq-0148-2", created_at: at(-12), created_by: "u-eng",
  }];
  // Projects: 5 from the design plus existing jobs enriched with stages and milestones.
  const stageDates = (upTo: number, start: number) => Object.fromEntries(PROJECT_STAGES.slice(0, upTo).map((s, i) => [s, at(start + i * 2)]));
  const ms = (total: number, received: number): ProjectMilestone[] => milestonesFromTerms(DEFAULT_TERMS.payment, total).map((m, i) => ({ id: uid("ms"), ...m, status: i < received ? "Received" : i === received ? "Pending" : "Later", ...(i < received ? { received_at: at(-20 + i * 10) } : {}) }));
  const mat = (rows: [string, number][]) => rows.filter(([s]) => pid(s)).map(([s, n]) => { const p = pid(s)!; return { product_id: p.id, name: p.name, sku: s, unit: p.unit ?? "Piece", planned: n, issued: 0 }; });
  const proj = (id: string, number: string, name: string, title: string, customer_id: string, engineer_id: string, stage: string, delivery: number, value: number, received: number, extra: Partial<ProjectJob> = {}): ProjectJob => ({
    id, number, name, title, customer_id, engineer_id, owner_id: "u-sm", stage, materials: [], issues: [], is_demo: true, delivery_on: at(delivery), value,
    stage_dates: stageDates(PROJECT_STAGES.indexOf(stage as never), -12), milestones: ms(value, received), docs: [], created_at: at(-14), branch_id: "br-dhk", ...extra,
  });
  const fresh = [
    proj("prj-0031", "PRJ-0031", "RO + IRP 10 m³/hr", "10 m³/hr RO plant with iron removal", "cus-greenfield", "u-eng", "Procurement", 40, 3043705, 1, { quotation_id: "cq-0148-2", materials: mat([["RO-MEM-8040", 6], ["FRP-1465", 3], ["MPV-2", 2], ["DOS-PUMP", 1]]), docs: [{ id: "pd-1", name: "Purchase order.pdf", at: at(-10) }, { id: "pd-2", name: "P&ID drawing v1.pdf", at: at(-8) }, { id: "pd-3", name: "Supplier proforma.pdf", at: at(-5) }] }),
    proj("prj-0028", "PRJ-0028", "DM plant 5 m³/hr", "Twin bed + mixed bed DM plant", "cus-meghna", "u-eng", "Delivery", -4, 6820000, 2, { delay_note: "Waiting for imported parts" }),
    proj("prj-0029", "PRJ-0029", "STP 80 m³/day", "MBBR sewage treatment plant", "cus-palmgarden", "u-eng", "Installation", 15, 5600000, 2, { branch_id: "br-ctg" }),
    proj("prj-0032", "PRJ-0032", "RO + bottling line", "Bottling line pre-treatment", "cus-sunrisebev", "u-eng", "Design", 55, 10900000, 1),
    proj("prj-0024", "PRJ-0024", "Pool filtration", "Pool filtration and dosing", "cus-hillview", "u-eng", "Handover", -20, 2600000, 3, { completed: true, completed_at: at(-20), commissions: [{ id: "cm-demo-1", employee_id: "emp-3", percent: 2 }, { id: "cm-demo-2", employee_id: "emp-1", percent: 1 }], stage_dates: stageDates(7, -60), branch_id: "br-ctg" }),
  ];
  db.projects = [...fresh, ...(db.projects ?? []).filter((p) => !fresh.some((f) => f.id === p.id)).map((p) => ({ ...p, stage: PROJECT_STAGES.includes(p.stage as never) ? p.stage : p.stage === "Survey done" ? "Design" : "Procurement", milestones: p.milestones ?? ms(p.value ?? 1500000, 1), value: p.value ?? 1500000, delivery_on: p.delivery_on ?? at(30), stage_dates: p.stage_dates ?? {}, docs: p.docs ?? [] }))];
  // Service: consumables with last-changed + interval, AMC contracts, tickets.
  const eq = db.crm_equipment ?? [];
  const setEq = (id: string, patch: Partial<CrmEquipment>) => { const e = eq.find((x) => x.id === id); if (e) Object.assign(e, patch); };
  setEq("eq-2", { name: "8\" RO membrane ×6 (Toray)", note: "RO plant 5 m³/hr", last_changed_on: at(-420), every_months: 14, product_sku: "RO-MEM-8040", qty: 6 });
  setEq("eq-5", { name: "5 micron cartridge ×20", note: "Bottling RO line", last_changed_on: at(-150), every_months: 6, product_sku: "CART-5M-40", qty: 20 });
  setEq("eq-4", { name: "Cation resin 200 L", note: "Water softener", next_due_on: at(-5), last_changed_on: at(-660), every_months: 22, product_sku: "RESIN-CAT-25", qty: 8 });
  eq.push(
    { id: "eq-7", customer_id: "cus-citycare", name: "UV lamp set", note: "UV disinfection", next_due_on: at(15), last_changed_on: at(-330), every_months: 12, task_title: "UV lamp replacement", product_sku: "UV-LAMP-40W", qty: 4 },
    { id: "eq-8", customer_id: "cus-hillview", name: "Sand media + pool chemicals", note: "Pool filtration", next_due_on: at(28), last_changed_on: at(-240), every_months: 9, task_title: "Sand media change" },
  );
  db.crm_equipment = eq;
  const amc = db.crm_amc ?? [];
  amc.push(
    { id: "amc-4", customer_id: "cus-apex", title: "AMC renewal (ETP)", ends_on: at(21), value: 210000, equipment: "ETP 120 m³/day", starts_on: at(-344), visits: 4, renew_days: 30, status: "Active" },
    { id: "amc-5", customer_id: "cus-bluelagoon", title: "AMC renewal", ends_on: at(27), value: 95000, equipment: "Pool plant", starts_on: at(-338), visits: 4, renew_days: 30, status: "Active" },
    { id: "amc-6", customer_id: "cus-hillview", title: "AMC", ends_on: at(300), value: 120000, equipment: "Pool filtration", starts_on: at(-65), visits: 4, renew_days: 30, status: "Active" },
  );
  db.crm_amc = amc.map((a) => ({ visits: 4, renew_days: 30, status: "Active" as const, starts_on: new Date(new Date(a.ends_on).getTime() - 365 * DAY).toISOString(), ...a }));
  db.crm_tickets = [
    { id: "tk-1", number: "ST-0041", customer_id: "cus-meghna", equipment: "DM plant", issue: "Low permeate flow", priority: "High", engineer_id: "u-eng", status: "Open", parts: [], photos: [], created_at: at(-1) },
    { id: "tk-2", number: "ST-0042", customer_id: "cus-greenfield", equipment: "RO plant, 5 m³/hr", issue: "Dosing pump not priming", priority: "High", engineer_id: "u-eng", status: "In progress", parts: [], photos: [], created_at: at(-2) },
    { id: "tk-3", number: "ST-0043", customer_id: "cus-hillview", equipment: "Pool filtration", issue: "Routine inspection", priority: "Normal", engineer_id: "u-eng", status: "Open", parts: [], photos: [], created_at: at(-3) },
  ];
  db.crm_master = structuredClone(DEFAULT_MASTER);
  db.crm_notify = { in_app: true, email: true, sms: false, whatsapp: false };
  syncRefs(db);
  db.crm_ops_v = 1;
}
const oread = (): ODB => { const db = read() as ODB; if (db.crm_ops_v !== 1) return octx((d) => d); return db; };
/** People who can be put in charge of a project, survey or service job: every employee on the staff list (Employees page), plus
 * any engineer or sales manager login that is not linked to an employee yet. A linked employee is stored by login id, so
 * "my projects" scoping keeps working. */
function staffPick(db: ODB) {
  const emps = ((db as unknown as { hr_employees?: Array<{ id: string; user_id?: string; full_name: string; designation: string; branch_id?: string; status: string }> }).hr_employees ?? []).filter((e) => e.status !== "Left");
  const linked = new Set(emps.map((e) => e.user_id).filter(Boolean));
  return [
    ...emps.map((e) => ({ id: e.user_id ?? e.id, name: e.full_name, role: e.designation, branch: branchName(db, e.branch_id) })),
    ...db.users.filter((x) => x.is_active && !linked.has(x.id) && x.roles.some((r) => ["engineer", "sales_manager"].includes(r))).map((x) => ({ id: x.id, name: x.full_name, role: x.roles.includes("engineer") ? "Site engineer" : "Sales manager", branch: branchName(db, x.branch_id) })),
  ];
}

const octx = <T>(fn: (db: ODB) => T) => ctx((d) => { const db = d as ODB; seedOps(db); return fn(db); });

const totalsOf = (q: CrmQuotation) => quotationTotals(q.lines, q.discount_pct, q.vat_rate);
/** Keep the Prompt 10 quotation refs (dashboard, customer 360) in step with the builder. Latest version per number. */
function syncRefs(db: ODB) {
  const latest = new Map<string, CrmQuotation>();
  for (const q of db.crm_quotations ?? []) { const c = latest.get(q.number); if (!c || q.version > c.version) latest.set(q.number, q); }
  const map: Record<string, "Sent" | "Draft" | "Approved" | "Lost"> = { Draft: "Draft", "Awaiting approval": "Draft", Sent: "Sent", Approved: "Approved", Rejected: "Lost", Expired: "Lost", Superseded: "Draft" };
  db.crm_quotes = [...latest.values()].map((q) => ({ id: q.id, number: q.number, version: q.version, customer_id: q.customer_id, total: totalsOf(q).total, status: map[q.status] ?? "Draft", sent_at: q.sent_at ?? q.created_at }));
}
const custName = (db: ODB, id?: string) => db.customers.find((c) => c.id === id)?.name ?? "—";
const audit = (db: ODB, u: MockUser, action: string, entity: string, summary: string) => db.audit_log.unshift({ id: uid("aud"), actor_id: u.id, actor_name: u.full_name, action, entity, summary, created_at: nowIso() });
const notify = (db: ODB, n: { user_id?: string; roles?: MockUser["roles"]; title: string; body: string; link: string }) => db.notifications.unshift({ id: uid("n"), is_read: false, created_at: nowIso(), ...n });
const addTask = (db: ODB, t: { title: string; due_at: string; assignee_id: string; type?: "Call" | "Meeting" | "Other" | "Visit" | "Renewal" | "Email"; customer_id?: string; quotation_id?: string; project_id?: string; auto_key?: string }, by: string) => {
  if (t.auto_key && db.crm_tasks?.some((x) => x.auto_key === t.auto_key)) return;
  (db.crm_tasks ??= []).push({ id: uid("task"), status: "Open", created_by: by, created_at: nowIso(), type: t.type ?? "Call", ...t });
};
const seqNext = (db: ODB, key: string) => { const n = (db.counters[key] ?? 0) + 1; db.counters = { ...db.counters, [key]: n }; return n; };
function nextQuoteNo(db: ODB) {
  const y = new Date().getFullYear();
  const max = Math.max(153, ...(db.crm_quotations ?? []).filter((q) => q.number.startsWith(`QT-${y}-`)).map((q) => Number(q.number.slice(-4))));
  return `QT-${y}-${String(Math.max(max + 1, seqNext(db, `QT-${y}`))).padStart(4, "0")}`;
}

// ---------- surveys ----------
function scopeQuote(u: MockUser, q: CrmQuotation) { return !isExecOnly(u) || q.owner_id === u.id; }
function surveyView(db: ODB, s: CrmSurvey) {
  return { ...s, customer: custName(db, s.customer_id), engineer: userName(db, s.engineer_id), engineer_branch: branchName(db, db.users.find((x) => x.id === s.engineer_id)?.branch_id), progress: surveyProgress(s), auto: recommendSystems({ source: s.water_source, tds: s.tds, iron: s.iron, application: s.application, capacity: s.capacity }) };
}
export type SurveyView = ReturnType<typeof surveyView>;
export type SurveyInput = Omit<CrmSurvey, "id" | "number" | "status" | "created_at" | "created_by" | "quotation_id">;

export const surveys = {
  async list() { await delay(); requireRoles(CRM_ACCESS.surveys); const db = oread(); return (db.crm_surveys ?? []).map((s) => surveyView(db, s)).reverse(); },
  async get(input: { id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.surveys); const db = oread();
    const s = db.crm_surveys?.find((x) => x.id === input.id); if (!s) throw new ApiError("not_found", "Survey not found.");
    return { ...surveyView(db, s), can_edit: has(u, CRM_ACCESS.surveys_edit) && s.status === "Draft" || has(u, ["admin"]), can_quote: has(u, CRM_ACCESS.quotations_edit) };
  },
  async options() {
    // Only customer and engineer names for pick lists, so anyone who can open Tasks, Quotations or Surveys may read it.
    await delay(60, 120); requireRoles([...new Set([...CRM_ACCESS.surveys, ...CRM_ACCESS.tasks])]); const db = oread();
    return { customers: db.customers.filter((c) => !c.is_walk_in).map((c) => ({ id: c.id, name: c.name, address: c.address })), engineers: staffPick(db) };
  },
  async save(input: { id?: string | undefined; data: SurveyInput; submit?: boolean }) {
    await delay(); const u = requireRoles(CRM_ACCESS.surveys_edit);
    if (input.submit && !input.data.customer_id) throw new ApiError("invalid", "Choose the customer.");
    return octx((db) => {
      let s = input.id ? db.crm_surveys?.find((x) => x.id === input.id) : undefined;
      if (input.id && !s) throw new ApiError("not_found", "Survey not found.");
      if (!s) { const n = Math.max(21, ...(db.crm_surveys ?? []).map((x) => Number(x.number.slice(3)))) + 1; s = { id: uid("sv"), number: `SV-${String(n).padStart(4, "0")}`, status: "Draft", photos: [], recommended: [], created_at: nowIso(), created_by: u.id }; (db.crm_surveys ??= []).push(s); }
      Object.assign(s, input.data);
      if (input.submit) {
        const p = surveyProgress(s);
        if (p.done < 3) throw new ApiError("invalid", "Complete site, water and requirement sections before submitting.");
        s.status = "Submitted"; audit(db, u, "survey_submit", "surveys", `${s.number} · ${custName(db, s.customer_id)}`);
      }
      return { id: s.id, number: s.number };
    });
  },
  /** Copies the recommended systems to a new draft quotation. */
  async createQuotation(input: { id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations_edit);
    return octx((db) => {
      const s = db.crm_surveys?.find((x) => x.id === input.id); if (!s) throw new ApiError("not_found", "Survey not found.");
      if (!s.customer_id) throw new ApiError("invalid", "Choose the customer first.");
      if (s.quotation_id && db.crm_quotations?.some((q) => q.id === s.quotation_id && q.status !== "Superseded")) return { id: s.quotation_id };
      const rec = s.recommended.length ? s.recommended : recommendSystems({ source: s.water_source, tds: s.tds, iron: s.iron, application: s.application, capacity: s.capacity });
      const q = newQuote(db, u, s.customer_id, rec.map((r) => ({ id: uid("ql"), name: r, description: [s.capacity, s.application].filter(Boolean).join(" · "), brand: "Smart Water assembled", qty: 1, price: 0 })));
      q.survey_id = s.id; s.quotation_id = q.id;
      audit(db, u, "survey_to_quote", "quotations", `${s.number} → ${q.number}`);
      return { id: q.id };
    });
  },
};

// ---------- quotations ----------
function newQuote(db: ODB, u: MockUser, customer_id: string, lines: QuoteLine[]): CrmQuotation {
  const q: CrmQuotation = { id: uid("cq"), number: nextQuoteNo(db), version: 1, customer_id, owner_id: u.id, branch_id: u.branch_id ?? "br-dhk", lines, discount_pct: 0, vat_rate: db.company.vat_rate ?? 15, terms: { ...DEFAULT_TERMS }, status: "Draft", token: uid("t").slice(2), created_at: nowIso(), valid_until: at(15).slice(0, 10) };
  (db.crm_quotations ??= []).push(q); syncRefs(db); return q;
}
function quoteRow(db: ODB, q: CrmQuotation) {
  const t = totalsOf(q);
  const expired = ["Sent", "Draft", "Awaiting approval"].includes(q.status) && new Date(q.valid_until).getTime() < Date.now() - DAY;
  return { id: q.id, number: q.number, version: q.version, customer: custName(db, q.customer_id), customer_id: q.customer_id, total: t.total, owner: shortName(userName(db, q.owner_id)), owner_id: q.owner_id, branch: branchName(db, q.branch_id), branch_id: q.branch_id, status: (expired ? "Expired" : q.status) as QuoteStatus, valid_until: q.valid_until, sent_at: q.sent_at, opened_at: q.opened_at, created_at: q.created_at };
}
const getQ = (db: ODB, u: MockUser, id: string) => { const q = db.crm_quotations?.find((x) => x.id === id); if (!q || !scopeQuote(u, q)) throw new ApiError("not_found", "Quotation not found."); return q; };
const limitPct = (db: ODB) => db.company.discount_limit_pct ?? 5;

export const crmQuotations = {
  async list(input: { status?: string | undefined; owner?: string | undefined; branch?: string | undefined; days?: number | undefined } = {}) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations); const db = oread();
    const all = (db.crm_quotations ?? []).filter((q) => scopeQuote(u, q) && q.status !== "Superseded").map((q) => quoteRow(db, q));
    const rows = all.filter((r) => (!input.status || r.status === input.status) && (!input.owner || r.owner_id === input.owner) && (!input.branch || r.branch_id === input.branch) && (!input.days || Date.now() - new Date(r.created_at).getTime() <= input.days * DAY)).sort((a, b) => b.number.localeCompare(a.number));
    const open = all.filter((r) => ["Sent", "Draft", "Awaiting approval"].includes(r.status));
    const decided = all.filter((r) => ["Approved", "Rejected", "Expired"].includes(r.status));
    return {
      rows, kpi: { open: open.length, open_value: open.reduce((a, r) => a + r.total, 0), win_rate: decided.length ? Math.round((all.filter((r) => r.status === "Approved").length / decided.length) * 100) : 0, awaiting: all.filter((r) => r.status === "Awaiting approval").length },
      owners: [...new Map(all.map((r) => [r.owner_id, r.owner])).entries()].map(([id, name]) => ({ id, name })),
      can_create: has(u, CRM_ACCESS.quotations_edit),
    };
  },
  async get(input: { id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations); const db = oread();
    const q = getQ(db, u, input.id); const t = totalsOf(q);
    const survey = q.survey_id ? db.crm_surveys?.find((s) => s.id === q.survey_id) : undefined;
    const versions = (db.crm_quotations ?? []).filter((x) => x.number === q.number).map((x) => ({ id: x.id, version: x.version, status: x.status })).sort((a, b) => a.version - b.version);
    const edit = has(u, CRM_ACCESS.quotations_edit) && ["Draft", "Awaiting approval"].includes(q.status);
    const cust = db.customers.find((c) => c.id === q.customer_id);
    return {
      ...structuredClone(q), totals: t, customer: custName(db, q.customer_id), customer_phone: cust?.phone, customer_email: cust?.email, owner: userName(db, q.owner_id),
      survey_label: survey ? `${survey.number} · ${survey.visit_on ? new Date(survey.visit_on).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : ""} · ${survey.capacity ?? ""} ${survey.recommended.slice(0, 2).join(" + ")}`.trim() : undefined,
      versions, limit_pct: limitPct(db), needs_approval: needsDiscountApproval(q.discount_pct, limitPct(db)) && !q.discount_ok,
      project_number: q.project_id ? db.projects?.find((p) => p.id === q.project_id)?.number : undefined,
      order_number: q.order_id ? db.sales_orders?.find((o) => o.id === q.order_id)?.number : undefined,
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })),
      customers: edit ? db.customers.filter((c) => !c.is_walk_in).map((c) => ({ id: c.id, name: c.name })) : [],
      terms_templates: db.crm_master?.terms_templates ?? DEFAULT_MASTER.terms_templates, brands: db.crm_master?.brands ?? DEFAULT_MASTER.brands,
      message: db.crm_master?.message_templates.find((m) => m.name === "Quotation sent")?.text ?? DEFAULT_MASTER.message_templates[0]!.text,
      can: { edit, send: has(u, CRM_ACCESS.quotations_edit) && ["Draft", "Sent"].includes(q.status), approve: has(u, CRM_ACCESS.approve_discount) && q.status === "Awaiting approval", version: has(u, CRM_ACCESS.quotations_edit) && q.status !== "Superseded", decide: has(u, CRM_ACCESS.quotations_edit) && q.status === "Sent", convert: has(u, CRM_ACCESS.projects_edit) && q.status === "Approved" && !q.project_id, order: has(u, ["admin", "sales_manager"]) && q.status === "Approved" && !q.order_id },
    };
  },
  async create(input: { customer_id: string; lines?: { product_id?: string; name: string; qty: number; price: number; brand?: string; description?: string }[] }) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations_edit);
    return octx((db) => {
      if (!db.customers.some((c) => c.id === input.customer_id)) throw new ApiError("invalid", "Choose a customer.");
      const q = newQuote(db, u, input.customer_id, (input.lines ?? []).map((l) => ({ id: uid("ql"), brand: "Standard", ...l })));
      audit(db, u, "quote_create", "quotations", `${q.number} · ${custName(db, q.customer_id)}`);
      return { id: q.id };
    });
  },
  /** Saves editable fields. Totals are never accepted from the client. */
  async save(input: { id: string; patch: Partial<Pick<CrmQuotation, "customer_id" | "contact" | "valid_until" | "lines" | "discount_pct" | "terms">> }) {
    await delay(80, 160); const u = requireRoles(CRM_ACCESS.quotations_edit);
    return octx((db) => {
      const q = getQ(db, u, input.id);
      if (!["Draft", "Awaiting approval"].includes(q.status)) throw new ApiError("invalid", "Sent quotations are locked. Duplicate as a new version to change it.");
      const p = input.patch;
      if (p.lines) for (const l of p.lines) { if (!l.name.trim()) throw new ApiError("invalid", "Every item needs a name."); if (!(l.qty > 0)) throw new ApiError("invalid", `${l.name}: quantity must be above 0.`); if (l.price < 0) throw new ApiError("invalid", `${l.name}: price cannot be negative.`); }
      if (p.discount_pct !== undefined && (p.discount_pct < 0 || p.discount_pct > 50)) throw new ApiError("invalid", "Discount must be between 0% and 50%.");
      const before = q.discount_pct;
      Object.assign(q, structuredClone(p));
      if (p.discount_pct !== undefined && p.discount_pct !== before) { q.discount_ok = false; if (q.status === "Awaiting approval") q.status = "Draft"; }
      syncRefs(db);
      return { totals: totalsOf(q) };
    });
  },
  /** Discount above the limit → Awaiting approval + manager task; otherwise Sent with a follow-up task in 3 days. */
  async send(input: { id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations_edit);
    return octx((db) => {
      const q = getQ(db, u, input.id);
      if (!q.lines.length) throw new ApiError("invalid", "Add at least one item.");
      if (q.lines.some((l) => !(l.price > 0))) throw new ApiError("invalid", "Every item needs a price before sending.");
      if (needsDiscountApproval(q.discount_pct, limitPct(db)) && !q.discount_ok) {
        q.status = "Awaiting approval";
        const mgr = db.users.find((x) => x.roles.includes("sales_manager") && x.is_active)?.id ?? "u-admin";
        addTask(db, { title: `Approve ${q.discount_pct}% discount · ${q.number}`, due_at: at(0, 17), assignee_id: mgr, type: "Other", customer_id: q.customer_id, quotation_id: q.id, auto_key: `approve-${q.id}` }, u.id);
        notify(db, { roles: ["admin", "sales_manager"], title: "Discount approval needed", body: `${q.number} v${q.version} asks for ${q.discount_pct}%.`, link: `/admin/crm/quotations/${q.id}` });
        audit(db, u, "quote_approval_request", "quotations", `${q.number} v${q.version}: ${q.discount_pct}% discount`);
        syncRefs(db);
        return { status: "awaiting_approval" as const };
      }
      q.status = "Sent"; q.sent_at = nowIso();
      addTask(db, { title: `Follow up ${q.number} v${q.version}`, due_at: at(3, 11), assignee_id: q.owner_id, customer_id: q.customer_id, quotation_id: q.id, auto_key: `qfollow-${q.id}` }, u.id);
      audit(db, u, "quote_send", "quotations", `${q.number} v${q.version} sent to ${custName(db, q.customer_id)}`);
      syncRefs(db);
      return { status: "sent" as const, token: q.token };
    });
  },
  async approveDiscount(input: { id: string; approve?: boolean }) {
    await delay(); const u = requireRoles(CRM_ACCESS.approve_discount);
    return octx((db) => {
      const q = getQ(db, u, input.id);
      if (q.status !== "Awaiting approval") throw new ApiError("invalid", "This quotation is not waiting for approval.");
      for (const t of db.crm_tasks ?? []) if (t.auto_key === `approve-${q.id}`) { t.status = "Done"; t.done_at = nowIso(); }
      if (input.approve === false) { q.status = "Draft"; audit(db, u, "discount_declined", "quotations", `${q.number}: ${q.discount_pct}% declined`); notify(db, { user_id: q.owner_id, title: "Discount declined", body: `${q.number}: lower the discount and send again.`, link: `/admin/crm/quotations/${q.id}` }); syncRefs(db); return { status: "Draft" as const }; }
      q.discount_ok = true; q.approved_by = u.id; q.status = "Draft";
      audit(db, u, "discount_approve", "quotations", `${u.full_name} approved a discount · ${q.number}`);
      notify(db, { user_id: q.owner_id, title: "Discount approved", body: `${q.number} v${q.version} can now be sent.`, link: `/admin/crm/quotations/${q.id}` });
      syncRefs(db);
      return { status: "Draft" as const };
    });
  },
  /** Duplicate as a new version with the same number; the old version is superseded. */
  async newVersion(input: { id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations_edit);
    return octx((db) => {
      const q = getQ(db, u, input.id);
      const max = Math.max(...(db.crm_quotations ?? []).filter((x) => x.number === q.number).map((x) => x.version));
      const copy: CrmQuotation = { ...structuredClone(q), id: uid("cq"), version: max + 1, status: "Draft", token: uid("t").slice(2), created_at: nowIso(), discount_ok: false, owner_id: q.owner_id, lines: q.lines.map((l) => ({ ...structuredClone(l), id: uid("ql") })) };
      for (const k of ["sent_at", "opened_at", "accepted_at", "project_id", "order_id", "approved_by", "lost_reason"] as const) delete copy[k];
      if (!["Approved"].includes(q.status)) q.status = "Superseded";
      db.crm_quotations!.push(copy);
      audit(db, u, "quote_version", "quotations", `${q.number} v${copy.version} created`);
      syncRefs(db);
      return { id: copy.id, version: copy.version };
    });
  },
  async decide(input: { id: string; outcome: "Approved" | "Rejected"; reason?: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations_edit);
    return octx((db) => {
      const q = getQ(db, u, input.id);
      if (q.status !== "Sent") throw new ApiError("invalid", "Only sent quotations can be accepted or rejected.");
      if (input.outcome === "Rejected" && !input.reason) throw new ApiError("invalid", "Choose why the deal was lost.");
      q.status = input.outcome; if (input.outcome === "Approved") q.accepted_at = nowIso(); else q.lost_reason = input.reason;
      audit(db, u, input.outcome === "Approved" ? "quote_accept" : "quote_reject", "quotations", `${q.number} v${q.version} ${input.outcome.toLowerCase()}`);
      syncRefs(db);
      return { status: q.status };
    });
  },
  /** Public tracking page. Records the first open and notifies the owner. Returns only customer-facing fields. */
  async publicView(input: { token: string }) {
    await delay(100, 200);
    return transaction((d) => {
      const db = d as unknown as ODB;
      const q = (db.crm_quotations ?? []).find((x) => x.token === input.token && ["Sent", "Approved", "Rejected"].includes(x.status));
      if (!q) throw new ApiError("not_found", "This quotation link is not valid.");
      if (!q.opened_at) { q.opened_at = nowIso(); notify(db, { user_id: q.owner_id, title: "Quotation opened", body: `${q.number} v${q.version} was opened by the customer.`, link: `/admin/crm/quotations/${q.id}` }); }
      const t = totalsOf(q);
      return { number: q.number, version: q.version, customer: custName(db, q.customer_id), contact: q.contact, valid_until: q.valid_until, status: q.status, lines: q.lines.map((l) => ({ name: l.name, description: l.description, brand: l.brand, qty: l.qty, price: l.price, options: l.options?.map((o) => ({ label: o.label, brand: o.brand, price: o.price, note: o.note })) })), terms: q.terms, totals: t, company: { name: db.company.legal_name, phone: db.company.phone, email: db.company.email, tagline: db.company.tagline } };
    });
  },
  async publicAccept(input: { token: string }) {
    await delay();
    return transaction((d) => {
      const db = d as unknown as ODB;
      const q = (db.crm_quotations ?? []).find((x) => x.token === input.token && x.status === "Sent");
      if (!q) throw new ApiError("invalid", "This quotation can no longer be accepted online. Please call us.");
      q.status = "Approved"; q.accepted_at = nowIso();
      notify(db, { user_id: q.owner_id, title: "Quotation accepted", body: `${custName(db, q.customer_id)} accepted ${q.number} v${q.version}.`, link: `/admin/crm/quotations/${q.id}` });
      db.audit_log.unshift({ id: uid("aud"), action: "quote_accept_online", entity: "quotations", summary: `${q.number} v${q.version} accepted by customer`, created_at: nowIso() });
      syncRefs(db);
      return { ok: true as const };
    });
  },
  /** Approved quotation → project with 7 stages and milestones from the payment terms. */
  async toProject(input: { id: string; delivery_on?: string; engineer_id?: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.projects_edit);
    return octx((db) => {
      const q = getQ(db, u, input.id);
      if (q.status !== "Approved") throw new ApiError("invalid", "Only approved quotations can become projects.");
      if (q.project_id) throw new ApiError("invalid", "This quotation already has a project.");
      const n = Math.max(32, ...(db.projects ?? []).map((p) => Number(p.number.slice(4)) || 0)) + 1;
      const total = totalsOf(q).total;
      const p: ProjectJob = {
        id: uid("prj"), number: `PRJ-${String(n).padStart(4, "0")}`, name: q.lines[0]?.name ?? "Project", title: q.lines.slice(0, 2).map((l) => l.name).join(" + "), customer_id: q.customer_id, engineer_id: input.engineer_id ?? "u-eng", owner_id: q.owner_id,
        stage: PROJECT_STAGES[0], stage_dates: { [PROJECT_STAGES[0]]: nowIso() }, quotation_id: q.id, value: total, delivery_on: input.delivery_on ?? at(45), branch_id: q.branch_id, created_at: nowIso(),
        milestones: milestonesFromTerms(q.terms.payment, total).map((m, i) => ({ id: uid("ms"), ...m, status: i === 0 ? "Pending" : "Later" })),
        materials: q.lines.filter((l) => l.product_id).map((l) => ({ product_id: l.product_id!, name: l.name, sku: l.sku ?? "", unit: l.unit ?? "Piece", planned: l.qty, issued: 0 })), issues: [], docs: [],
      };
      (db.projects ??= []).push(p); q.project_id = p.id;
      audit(db, u, "quote_to_project", "projects", `${q.number} v${q.version} → ${p.number}`);
      return { id: p.id, number: p.number, stages: PROJECT_STAGES.length, milestones: p.milestones!.length };
    });
  },
  /** Approved quotation → inventory sales order (mirrored as an Accepted quotation for the Prompt 9 flow). */
  async toSalesOrder(input: { quotation_id: string; warehouse_id: string }) {
    const u = requireUser();
    const db0 = oread();
    const crmQ = db0.crm_quotations?.find((x) => x.id === input.quotation_id);
    if (!crmQ) return opsQuotations.toSalesOrder(input);
    if (!scopeQuote(u, crmQ) || crmQ.status !== "Approved") throw new ApiError("invalid", "Only approved quotations can become sales orders.");
    if (crmQ.order_id) throw new ApiError("invalid", "A sales order already exists for this quotation.");
    const mirrorId = `${crmQ.id}-so`;
    octx((db) => {
      if ((db.quotations ?? []).some((x) => x.id === mirrorId)) return;
      const f = 1 - crmQ.discount_pct / 100;
      const lines: InvoiceLine[] = crmQ.lines.filter((l) => l.product_id).map((l) => ({ product_id: l.product_id!, name: l.name, sku: l.sku ?? "", unit: l.unit ?? "Piece", qty: l.qty, price: Math.round(l.price * f), cost: 0 }));
      const service = Math.round(crmQ.lines.filter((l) => !l.product_id).reduce((a, l) => a + l.qty * l.price, 0) * f);
      const m: Quotation = { id: mirrorId, number: `${crmQ.number} v${crmQ.version}`, customer_id: crmQ.customer_id, status: "Accepted", owner_id: crmQ.owner_id, lines, service, accepted_at: crmQ.accepted_at ?? nowIso() };
      (db.quotations ??= []).push(m);
    });
    const r = await opsQuotations.toSalesOrder({ quotation_id: mirrorId, warehouse_id: input.warehouse_id });
    octx((db) => { const q = db.crm_quotations!.find((x) => x.id === crmQ.id)!; q.order_id = r.id; });
    return r;
  },
};

// ---------- projects ----------
function projectRow(db: ODB, p: ProjectJob) {
  const ms = p.milestones ?? [];
  const received = ms.filter((m) => m.status === "Received").length;
  const delayed = isDelayed(p.stage, p.delivery_on, new Date(), p.completed);
  return {
    id: p.id, number: p.number, name: p.name, title: p.title ?? p.name, customer: custName(db, p.customer_id), customer_id: p.customer_id, engineer: shortName(userName(db, p.engineer_id)), stage: p.stage,
    delivery_on: p.delivery_on, payment: ms.length ? (received === ms.length ? "Paid in full" : `${received} of ${ms.length} received`) : "—",
    status: p.completed ? "Completed" : delayed ? "Delayed" : "On track", delay_note: p.delay_note, progress: projectProgress(p.stage, p.completed),
    pending: ms.filter((m) => m.status !== "Received").reduce((a, m) => a + m.amount - (m.paid ?? 0), 0),
  };
}
/** Admin-set commission rows for one project: valid employee, percent 1-100, total at most 100. */
function cleanCommissions(db: ODB, rows: { id?: string; employee_id: string; percent: number }[], keep: ProjectCommission[] = []): ProjectCommission[] {
  const emps = (db as unknown as { hr_employees?: { id: string; status: string }[] }).hr_employees ?? [];
  const out: ProjectCommission[] = [];
  for (const r of rows) {
    if (!r.employee_id) continue;
    if (!emps.some((e) => e.id === r.employee_id && e.status !== "Left")) throw new ApiError("invalid", "Choose an employee from the Employees list.");
    const bad = percentError(r.percent); if (bad) throw new ApiError("invalid", bad);
    if (out.some((x) => x.employee_id === r.employee_id)) throw new ApiError("invalid", "The same employee is listed twice.");
    const old = r.id ? keep.find((k) => k.id === r.id) : undefined;
    out.push({ id: old?.id ?? uid("cm"), employee_id: r.employee_id, percent: Number(r.percent), ...(old?.paid_month ? { paid_month: old.paid_month, ...(old.paid_amount !== undefined ? { paid_amount: old.paid_amount } : {}) } : {}) });
  }
  for (const k of keep) if (k.paid_month && !out.some((x) => x.id === k.id)) throw new ApiError("in_use", "A commission that is already paid cannot be removed.");
  const bad = totalPercentError(out.map((x) => x.percent)); if (bad) throw new ApiError("invalid", bad);
  return out;
}
const getP = (db: ODB, id: string) => { const p = db.projects?.find((x) => x.id === id); if (!p) throw new ApiError("not_found", "Project not found."); return p; };
export const crmProjects = {
  async list() {
    await delay(); const u = requireRoles(CRM_ACCESS.projects); const db = oread();
    const rows = (db.projects ?? []).filter((p) => !isExecOnly(u) || p.owner_id === u.id || db.crm_profiles?.find((c) => c.customer_id === p.customer_id)?.owner_id === u.id).map((p) => projectRow(db, p)).sort((a, b) => b.number.localeCompare(a.number));
    const active = rows.filter((r) => r.status !== "Completed");
    const month = new Date().getMonth();
    return {
      rows, kpi: { active: active.length, delayed: rows.filter((r) => r.status === "Delayed").length, delay_note: rows.find((r) => r.status === "Delayed")?.delay_note, handover: (db.projects ?? []).filter((p) => p.stage === "Handover" && p.stage_dates?.["Handover"] && new Date(p.stage_dates["Handover"]).getMonth() === month || (!p.completed && p.stage === "Commissioning")).length, pending: active.reduce((a, r) => a + r.pending, 0) },
      featured: active.find((r) => r.stage === "Procurement")?.id ?? active[0]?.id,
      approved: (db.crm_quotations ?? []).filter((q) => q.status === "Approved" && !q.project_id && scopeQuote(u, q)).map((q) => ({ id: q.id, label: `${q.number} v${q.version} · ${custName(db, q.customer_id)}` })),
      can: { commission: u.roles.includes("admin"), edit: has(u, CRM_ACCESS.projects_edit), money: has(u, CRM_ACCESS.milestones), issue: has(u, ["admin", "store_manager", "engineer"]) },
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })),
      customers: db.customers.filter((c) => !c.is_walk_in).map((c) => ({ id: c.id, name: c.name })),
      engineers: staffPick(db),
      default_terms: DEFAULT_TERMS.payment,
      ...(u.roles.includes("admin") ? { employees: ((db as unknown as { hr_employees?: { id: string; full_name: string; designation: string; status: string }[] }).hr_employees ?? []).filter((e) => e.status !== "Left").map((e) => ({ id: e.id, name: e.full_name, designation: e.designation })) } : {}),
    };
  },
  /** A project that does not come from a quotation (work agreed by phone, a repair job, a small order). */
  async create(input: { customer_id: string; title: string; value: number; delivery_on?: string; engineer_id?: string; payment_terms?: string; commissions?: { employee_id: string; percent: number }[] }) {
    await delay(); const u = requireRoles(CRM_ACCESS.projects_edit);
    if (input.commissions?.length && !u.roles.includes("admin")) throw new ApiError("forbidden", "Only an admin can set commission.");
    const title = input.title?.trim();
    if (!title) throw new ApiError("invalid", "Enter a project name.");
    const value = Number(input.value);
    if (!Number.isFinite(value) || value < 0) throw new ApiError("invalid", "Enter the project value (0 if not known yet).");
    return octx((db) => {
      const c = db.customers.find((x) => x.id === input.customer_id && !x.is_walk_in);
      if (!c) throw new ApiError("invalid", "Choose a customer. Add the customer first if they are not in the list.");
      const n = Math.max(32, ...(db.projects ?? []).map((p) => Number(p.number.slice(4)) || 0)) + 1;
      const terms = input.payment_terms?.trim() || DEFAULT_TERMS.payment;
      const p: ProjectJob = {
        id: uid("prj"), number: `PRJ-${String(n).padStart(4, "0")}`, name: title, title, customer_id: c.id, engineer_id: input.engineer_id || u.id, owner_id: u.id,
        stage: PROJECT_STAGES[0], stage_dates: { [PROJECT_STAGES[0]]: nowIso() }, value, delivery_on: input.delivery_on || at(45), branch_id: u.branch_id ?? "br-dhk", created_at: nowIso(),
        milestones: value > 0 ? milestonesFromTerms(terms, value).map((m, i) => ({ id: uid("ms"), ...m, status: i === 0 ? "Pending" : "Later" })) : [],
        materials: [], issues: [], docs: [],
      };
      if (input.commissions?.length) p.commissions = cleanCommissions(db, input.commissions);
      (db.projects ??= []).push(p);
      audit(db, u, "project_create", "projects", `${p.number} ${title} for ${c.name}`);
      return { id: p.id, number: p.number, stages: PROJECT_STAGES.length, milestones: p.milestones!.length };
    });
  },
  async get(input: { id: string }) {
    await delay(60, 140); requireRoles(CRM_ACCESS.projects); const db = oread(); const p = getP(db, input.id);
    const idx = PROJECT_STAGES.indexOf(p.stage as never);
    return {
      ...projectRow(db, p), steps: PROJECT_STAGES.map((s, i) => ({ name: s, state: p.completed || i < idx ? "done" : i === idx ? "current" : "pending", at: p.stage_dates?.[s] })),
      milestones: p.milestones ?? [], docs: p.docs ?? [], materials: p.materials, quotation: p.quotation_id ? db.crm_quotations?.find((q) => q.id === p.quotation_id)?.number : undefined,
      issues: p.issues.map((i) => ({ ...i, items: i.lines.reduce((a, l) => a + l.qty, 0) })),
      payments: (p.payments ?? []).map((x) => ({ ...x })).sort((a, b) => b.at.localeCompare(a.at)), received_total: round2((p.payments ?? []).reduce((a, x) => a + x.amount, 0)),
      ...(canSeeCommission() ? { costing: { ...projectCosting(db as never, p), costs: (p.costs ?? []).map((c) => ({ ...c })) }, commission_base: projectCosting(db as never, p).profit, commissions: (p.commissions ?? []).map((c) => ({ id: c.id, employee_id: c.employee_id, name: empName(db, c.employee_id), percent: c.percent, amount: c.paid_amount ?? commissionAmount(projectCosting(db as never, p).profit, c.percent), state: commissionState(!!p.completed, c.paid_month) })) } : {}),
    };
  },
  /** Admin only: who earns commission on this project and how many percent of the project value. */
  async setCommissions(input: { id: string; commissions: { id?: string; employee_id: string; percent: number }[] }) {
    await delay(); const u = requireRoles(["admin"]);
    return octx((db) => {
      const p = getP(db, input.id);
      p.commissions = cleanCommissions(db, input.commissions ?? [], p.commissions ?? []);
      audit(db, u, "project_commission", "projects", `${p.number}: commission ${p.commissions.map((c) => `${empName(db, c.employee_id)} ${c.percent}%`).join(", ") || "none"}`);
      return { count: p.commissions.length };
    });
  },
  /** Money received from the customer: full or part, by Cash / Bank transfer / mobile banking. Fills the payment steps from the first one. */
  async receivePayment(input: { id: string; amount: number; method: string; reference?: string; note?: string; milestone_id?: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.milestones);
    const amount = round2(Number(input.amount));
    if (!(amount > 0)) throw new ApiError("invalid", "Enter the amount received.");
    if (!["Cash", "Bank transfer", "bKash", "Nagad", "Rocket", "Other mobile banking"].includes(input.method)) throw new ApiError("invalid", "Choose how the money was paid: Cash, Bank transfer or mobile banking.");
    return octx((db) => {
      const p = getP(db, input.id);
      const ms = p.milestones ?? [];
      const open = (input.milestone_id ? ms.filter((m) => m.id === input.milestone_id) : ms).filter((m) => m.status !== "Received");
      if (!open.length) throw new ApiError("invalid", "Every payment step is already received.");
      const due = round2(open.reduce((a, m) => a + (m.amount - (m.paid ?? 0)), 0));
      if (amount > due + 0.005) throw new ApiError("invalid", `Only BDT ${due} is still to receive${input.milestone_id ? " on this step" : ""}.`);
      let left = amount; const hit: string[] = [];
      for (const m of open) {
        if (left <= 0.004) break;
        const need = round2(m.amount - (m.paid ?? 0)), take = Math.min(need, left);
        m.paid = round2((m.paid ?? 0) + take); left = round2(left - take); hit.push(m.id);
        if ((m.paid ?? 0) >= m.amount - 0.005) { m.status = "Received"; m.received_at = nowIso(); }
      }
      const next = ms.find((x) => x.status === "Later"); if (next && !ms.some((x) => x.status === "Pending")) next.status = "Pending";
      (p.payments ??= []).push({ id: uid("pp"), amount, method: input.method, ...(input.reference?.trim() ? { reference: input.reference.trim() } : {}), ...(input.note?.trim() ? { note: input.note.trim() } : {}), at: nowIso(), by_name: u.full_name, milestone_ids: hit });
      audit(db, u, "project_payment", "projects", `${p.number}: ${input.method} BDT ${amount}`);
      return { received: amount, still_to_receive: round2(due - amount) };
    });
  },
  /** Admin / Accounts: a cost of the project (transport, labour, site expense). Materials issued from stock are counted automatically. */
  async addCost(input: { id: string; label: string; amount: number; date?: string }) {
    await delay(); const u = requireRoles(["admin", "accounts"]);
    const amount = round2(Number(input.amount));
    if (!input.label?.trim()) throw new ApiError("invalid", "Write what the cost was for.");
    if (!(amount > 0)) throw new ApiError("invalid", "Enter the cost amount.");
    return octx((db) => {
      const p = getP(db, input.id);
      const c: ProjectCost = { id: uid("pc"), label: input.label.trim().slice(0, 120), amount, date: input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : nowIso().slice(0, 10), by_name: u.full_name };
      (p.costs ??= []).push(c);
      audit(db, u, "project_cost", "projects", `${p.number}: cost ${c.label} ${amount}`);
      return { ok: true as const };
    });
  },
  async removeCost(input: { id: string; cost_id: string }) {
    await delay(); const u = requireRoles(["admin", "accounts"]);
    return octx((db) => {
      const p = getP(db, input.id);
      const before = p.costs?.length ?? 0;
      p.costs = (p.costs ?? []).filter((c) => c.id !== input.cost_id);
      if (p.costs.length === before) throw new ApiError("not_found", "Cost not found.");
      audit(db, u, "project_cost_remove", "projects", `${p.number}: cost removed`);
      return { ok: true as const };
    });
  },
  async advance(input: { id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.projects_edit);
    return octx((db) => {
      const p = getP(db, input.id); if (p.completed) throw new ApiError("invalid", "This project is already handed over.");
      const i = PROJECT_STAGES.indexOf(p.stage as never);
      (p.stage_dates ??= {})[p.stage] ??= nowIso();
      if (i >= PROJECT_STAGES.length - 1) {
        p.completed = true; p.completed_at = nowIso();
        // Handover: draft AMC + equipment record + first reminder.
        const name = p.title ?? p.name;
        (db.crm_amc ??= []).push({ id: uid("amc"), customer_id: p.customer_id, title: `AMC · ${p.number}`, ends_on: at(365), value: Math.round((p.value ?? 0) * 0.05), equipment: name, starts_on: nowIso(), visits: 4, renew_days: 30, status: "Draft" });
        (db.crm_equipment ??= []).push({ id: uid("eq"), customer_id: p.customer_id, name, note: `Handed over · ${p.number}`, installed_on: nowIso(), next_due_on: at(180), task_title: "First service visit" });
        audit(db, u, "project_handover", "projects", `${p.number} handed over; AMC draft created`);
        return { stage: p.stage, completed: true };
      }
      p.stage = PROJECT_STAGES[i + 1]!; p.stage_dates[p.stage] = nowIso();
      if (p.stage === "Delivery") { const m = p.milestones?.find((x) => x.status === "Later"); if (m) m.status = "Pending"; }
      audit(db, u, "project_stage", "projects", `${p.number} → ${p.stage}`);
      return { stage: p.stage, completed: false };
    });
  },
  async markReceived(input: { id: string; milestone_id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.milestones);
    return octx((db) => {
      const p = getP(db, input.id); const m = p.milestones?.find((x) => x.id === input.milestone_id);
      if (!m) throw new ApiError("not_found", "Milestone not found."); if (m.status === "Received") throw new ApiError("invalid", "Already received.");
      m.status = "Received"; m.received_at = nowIso(); m.paid = m.amount;
      const next = p.milestones!.find((x) => x.status === "Later"); if (next && !p.milestones!.some((x) => x.status === "Pending")) next.status = "Pending";
      audit(db, u, "milestone_received", "projects", `${p.number}: ${m.label} received`);
      return { ok: true as const };
    });
  },
  async addDocument(input: { id: string; name: string; url: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.projects_edit);
    return octx((db) => { const p = getP(db, input.id); (p.docs ??= []).push({ id: uid("pd"), name: input.name, url: input.url, at: nowIso() }); audit(db, u, "project_doc", "projects", `${p.number}: ${input.name}`); return { ok: true as const }; });
  },
  issueMaterials: projectJobs.issueMaterials,
};

// ---------- service & AMC ----------
export const service = {
  async overview() {
    await delay(); const u = requireRoles(CRM_ACCESS.service); const db = oread();
    const now = new Date();
    const eq = (db.crm_equipment ?? []).filter((e) => e.next_due_on).map((e) => {
      const days = daysUntil(e.next_due_on!, now);
      const months = e.last_changed_on ? Math.max(1, Math.round((now.getTime() - new Date(e.last_changed_on).getTime()) / (30.4 * DAY))) : undefined;
      return { id: e.id, customer_id: e.customer_id, customer: custName(db, e.customer_id).replace(/ Ltd\.?$/, ""), system: e.note, item: e.name, last: months ? `${months} months ago` : "—", due: e.next_due_on!, days, product_sku: e.product_sku, qty: e.qty ?? 1 };
    }).sort((a, b) => a.days - b.days);
    const amc = (db.crm_amc ?? []).map((a) => ({ ...a, customer: custName(db, a.customer_id), days: daysUntil(a.ends_on, now) }));
    const tickets = (db.crm_tickets ?? []).map((t) => ({ ...t, customer: custName(db, t.customer_id).replace(/ Ltd\.?$/, ""), engineer: shortName(userName(db, t.engineer_id)) })).sort((a, b) => (a.priority === "High" ? 0 : 1) - (b.priority === "High" ? 0 : 1) || b.created_at.localeCompare(a.created_at));
    const open = tickets.filter((t) => !["Resolved", "Closed"].includes(t.status));
    return {
      kpi: { open: open.length, high: open.filter((t) => t.priority === "High").length, active_amc: amc.filter((a) => a.days >= 0 && a.status !== "Draft").length, renewals: amc.filter((a) => a.days >= 0 && a.days <= 30).length, consumables: eq.filter((e) => e.days <= 30).length },
      reminders: eq.filter((e) => e.days <= 30), renewals: amc.filter((a) => a.days <= 30 && a.days >= -15).sort((a, b) => a.days - b.days), contracts: amc, tickets,
      customers: db.customers.filter((c) => !c.is_walk_in).map((c) => ({ id: c.id, name: c.name })), engineers: staffPick(db),
      equipment: (db.crm_equipment ?? []).map((e) => ({ id: e.id, customer_id: e.customer_id, name: e.note ? `${e.note} · ${e.name}` : e.name })),
      can_edit: has(u, CRM_ACCESS.service_edit), can_quote: has(u, CRM_ACCESS.quotations_edit),
    };
  },
  /** "Create quote" from a consumable reminder: draft quotation with the matching product. */
  async quoteFromReminder(input: { equipment_id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.quotations_edit);
    return octx((db) => {
      const e = db.crm_equipment?.find((x) => x.id === input.equipment_id); if (!e) throw new ApiError("not_found", "Reminder not found.");
      const p = e.product_sku ? db.products.find((x) => x.sku === e.product_sku) : undefined;
      const price = p ? (db.product_prices.find((x) => x.product_id === p.id && x.price_list === "retail")?.price ?? 0) : 0;
      const q = newQuote(db, u, e.customer_id, [{ id: uid("ql"), name: p?.name ?? e.name, description: `Replacement · ${e.note}`, brand: "Standard", qty: e.qty ?? 1, price, ...(p ? { product_id: p.id, sku: p.sku, unit: p.unit ?? "Piece" } : {}) }]);
      audit(db, u, "reminder_quote", "quotations", `${q.number} for ${e.name}`);
      return { id: q.id };
    });
  },
  async saveTicket(input: { id?: string | undefined; customer_id: string; equipment?: string; issue: string; priority: ServiceTicket["priority"]; engineer_id?: string; status: TicketStatus; notes?: string; parts?: { product_id: string; name: string; qty: number }[]; photos?: string[] }) {
    await delay(); const u = requireRoles(CRM_ACCESS.service_edit);
    if (!input.customer_id) throw new ApiError("invalid", "Choose the customer.");
    if (!input.issue.trim()) throw new ApiError("invalid", "Describe the issue.");
    if (["Resolved", "Closed"].includes(input.status) && !input.notes?.trim()) throw new ApiError("invalid", "Add resolution notes before resolving.");
    return octx((db) => {
      let t = input.id ? db.crm_tickets?.find((x) => x.id === input.id) : undefined;
      if (!t) { const n = Math.max(43, ...(db.crm_tickets ?? []).map((x) => Number(x.number.slice(3)))) + 1; t = { id: uid("tk"), number: `ST-${String(n).padStart(4, "0")}`, created_at: nowIso(), parts: [], photos: [], customer_id: input.customer_id, issue: "", priority: "Normal", status: "Open" }; (db.crm_tickets ??= []).push(t); }
      const { id: _id, ...rest } = input;
      Object.assign(t, { ...rest, parts: input.parts ?? t.parts, photos: input.photos ?? t.photos });
      if (t.engineer_id) addTask(db, { title: `Service: ${t.issue}`, due_at: at(1, 10), assignee_id: t.engineer_id, type: "Visit", customer_id: t.customer_id, auto_key: `ticket-${t.number}` }, u.id);
      audit(db, u, input.id ? "ticket_update" : "ticket_create", "service", `${t.number} · ${t.issue} · ${t.status}`);
      return { id: t.id, number: t.number };
    });
  },
  async createAmc(input: { customer_id: string; equipment: string; starts_on: string; ends_on: string; visits: number; value: number; terms_url?: string; renew_days?: number }) {
    await delay(); const u = requireRoles(CRM_ACCESS.service_edit);
    if (!input.customer_id) throw new ApiError("invalid", "Choose the customer.");
    if (!input.equipment.trim()) throw new ApiError("invalid", "Name the equipment covered.");
    if (!(new Date(input.ends_on) > new Date(input.starts_on))) throw new ApiError("invalid", "End date must be after the start date.");
    if (!(input.value > 0)) throw new ApiError("invalid", "Enter the contract amount.");
    return octx((db) => {
      const a: AmcContract = { id: uid("amc"), title: `AMC · ${input.equipment}`, status: "Active", renew_days: input.renew_days ?? 30, ...input, ...(input.terms_url ? { terms_url: input.terms_url } : {}) };
      (db.crm_amc ??= []).push(a);
      addTask(db, { title: `AMC renewal: ${custName(db, a.customer_id)}`, due_at: new Date(new Date(a.ends_on).getTime() - (a.renew_days ?? 30) * DAY).toISOString(), assignee_id: u.id, type: "Renewal", customer_id: a.customer_id, auto_key: `amc-${a.id}` }, u.id);
      audit(db, u, "amc_create", "service", `${a.title} for ${custName(db, a.customer_id)}`);
      return { id: a.id };
    });
  },
  async renewAmc(input: { id: string }) {
    await delay(); const u = requireRoles(CRM_ACCESS.service_edit);
    return octx((db) => { const a = db.crm_amc?.find((x) => x.id === input.id); if (!a) throw new ApiError("not_found", "Contract not found."); a.starts_on = a.ends_on; a.ends_on = new Date(new Date(a.ends_on).getTime() + 365 * DAY).toISOString(); a.status = "Active"; audit(db, u, "amc_renew", "service", `${a.title} renewed to ${a.ends_on.slice(0, 10)}`); return { ends_on: a.ends_on }; });
  },
};

// ---------- CRM reports ----------
/** History before the demo data (from 05-crm.json); live records are added on top. */
const BASE = {
  product: { "RO plants": 1.9e7, "ETP / STP": 1.4e7, Components: 0.9e7, "Chemicals, media": 0.6e7, "Service & AMC": 0.5e7, "Pool systems": 0.3e7 } as Record<string, number>,
  industry: { Pharmaceutical: 1.6e7, "Food and beverage": 1.3e7, Textile: 0.9e7, "Hotel and resort": 0.7e7, Hospital: 0.5e7, "Steel and power": 0.4e7 } as Record<string, number>,
  lost: { Price: 9, Competitor: 6, Budget: 4, "No response": 3 } as Record<string, number>,
  people: { "u-sm": [18, 7, 3, 6.2e6], "u-eng": [17, 6, 2, 4.15e6], "u-se": [13, 4, 1, 2.05e6] } as Record<string, [number, number, number, number]>,
  leads: 48, won: 6, quotes: 17, qwon: 6, days: 38,
};
const groupOf = (interest = "") => /ETP|STP/i.test(interest) ? "ETP / STP" : /pool/i.test(interest) ? "Pool systems" : /membrane|spare|component/i.test(interest) ? "Components" : /chemical|media|resin/i.test(interest) ? "Chemicals, media" : /AMC|service/i.test(interest) ? "Service & AMC" : "RO plants";
export const crmReports = {
  async crm(input: { months?: number | undefined; branch?: string | undefined; product?: string | undefined } = {}) {
    await delay(); const u = requireRoles(CRM_ACCESS.reports); const db = oread();
    const since = Date.now() - (input.months ?? 6) * 30.4 * DAY;
    const own = isExecOnly(u);
    const leads = (db.crm_leads ?? []).filter((l) => new Date(l.created_at ?? nowIso()).getTime() >= since && (!input.branch || l.branch_id === input.branch) && (!own || l.owner_id === u.id) && (!input.product || groupOf(l.product_interest) === input.product));
    const won = leads.filter((l) => l.stage === "Won"), lost = leads.filter((l) => l.stage === "Lost");
    const qs = (db.crm_quotations ?? []).filter((q) => q.status !== "Superseded" && q.status !== "Draft" && (!input.branch || q.branch_id === input.branch) && (!own || q.owner_id === u.id));
    const scale = own || input.branch || input.product ? 0 : 1; // history baseline only for the full company view
    const nLeads = BASE.leads * scale + leads.length, nWon = BASE.won * scale + won.length;
    const nQ = BASE.quotes * scale + qs.length, nQW = BASE.qwon * scale + qs.filter((q) => q.status === "Approved").length;
    const wonValue = won.reduce((a, l) => a + (l.expected_value ?? 0), 0) + 1.236e8 * scale;
    const add = (base: Record<string, number>, rows: [string, number][]) => { const m = new Map(Object.entries(base).map(([k, v]) => [k, v * scale])); for (const [k, v] of rows) m.set(k, (m.get(k) ?? 0) + v); return [...m].map(([name, value]) => ({ name, value })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value); };
    const ind = (cid?: string) => db.crm_profiles?.find((p) => p.customer_id === cid)?.industry ?? "Other";
    const people = db.users.filter((x) => x.roles.some((r) => ["sales_manager", "sales_executive", "engineer"].includes(r)) && (!own || x.id === u.id)).map((x) => {
      const b = (BASE.people[x.id] ?? [0, 0, 0, 0]).map((v) => v * scale) as [number, number, number, number];
      const l = leads.filter((y) => y.owner_id === x.id), w = l.filter((y) => y.stage === "Won");
      const leadsN = b[0] + l.length, wonN = b[2] + w.length;
      return { name: `${shortName(x.full_name)} · ${branchName(db, x.branch_id)}`, leads: leadsN, quotations: b[1] + qs.filter((q) => q.owner_id === x.id).length, won: wonN, revenue: b[3] + w.reduce((a, y) => a + (y.expected_value ?? 0), 0), conversion: leadsN ? Math.round((wonN / leadsN) * 1000) / 10 : 0 };
    }).sort((a, b) => b.revenue - a.revenue);
    const branches = db.branches.map((br) => { const l = leads.filter((x) => x.branch_id === br.id); const base = scale ? (br.id === "br-ctg" ? [14, 2, 3.4e6] : [34, 4, 9e6]) : [0, 0, 0]; return { name: branchName(db, br.id), leads: base[0]! + l.length, won: base[1]! + l.filter((x) => x.stage === "Won").length, revenue: base[2]! + l.filter((x) => x.stage === "Won").reduce((a, x) => a + (x.expected_value ?? 0), 0) }; });
    const closeDays = won.map((l) => (new Date(l.updated_at ?? nowIso()).getTime() - new Date(l.created_at ?? nowIso()).getTime()) / DAY);
    return {
      kpi: { lead_rate: nLeads ? Math.round((nWon / nLeads) * 1000) / 10 : 0, leads: nLeads, won: nWon, quote_rate: nQ ? Math.round((nQW / nQ) * 100) : 0, quotes: nQ, quotes_won: nQW, avg_deal: nWon ? wonValue / nWon : 0, avg_days: Math.round((BASE.days * BASE.won * scale + closeDays.reduce((a, d) => a + d, 0)) / Math.max(1, BASE.won * scale + closeDays.length)) },
      by_product: add(BASE.product, won.map((l) => [groupOf(l.product_interest), l.expected_value ?? 0])),
      by_industry: add(BASE.industry, won.map((l) => [ind(l.customer_id), l.expected_value ?? 0])),
      lost: add(BASE.lost, lost.map((l) => [l.lost_reason ?? "Other", 1])),
      people, branches, groups: Object.keys(BASE.product), scoped: own,
    };
  },
};

// ---------- master data & notifications ----------
export const crmSettings = {
  async master() {
    await delay(100, 200); requireUser();
    const db = load() as unknown as ODB;
    return { branches: db.branches, warehouses: db.warehouses, crm: structuredClone(db.crm_master ?? DEFAULT_MASTER) };
  },
  async saveMaster(input: { key: keyof CrmMaster; value: CrmMaster[keyof CrmMaster] }) {
    await delay(); const u = requireRoles(["admin"]);
    if (input.key === "stages") throw new ApiError("invalid", "Pipeline stages are fixed in Phase 1.");
    return octx((db) => { db.crm_master ??= structuredClone(DEFAULT_MASTER); (db.crm_master as unknown as Record<string, unknown>)[input.key] = structuredClone(input.value); audit(db, u, "master_update", "settings", `Master data: ${input.key}`); return { ok: true as const }; });
  },
  async notifyPrefs() { await delay(60, 120); requireRoles(["admin"]); return oread().crm_notify ?? { in_app: true, email: true, sms: false, whatsapp: false }; },
  async saveNotifyPrefs(input: Partial<NotifyPrefs>) {
    await delay(); const u = requireRoles(["admin"]);
    if (input.whatsapp) throw new ApiError("invalid", "WhatsApp reminders arrive in Phase 2.");
    return octx((db) => { db.crm_notify = { ...(db.crm_notify ?? { in_app: true, email: true, sms: false, whatsapp: false }), ...input }; audit(db, u, "notify_update", "settings", "Notification settings changed"); return db.crm_notify; });
  },
  async savePermission(input: { role: string; resource: string; level: "full" | "own" | "view" | "none" }) {
    await delay(); const u = requireRoles(["admin"]);
    if (input.role === "admin") throw new ApiError("invalid", "Admin always has full access.");
    return octx((db) => {
      const row = db.role_permissions.find((r) => r.role === input.role && r.resource === input.resource);
      if (row) row.level = input.level; else db.role_permissions.push({ ...input });
      audit(db, u, "permission_change", "settings", `${input.role} · ${input.resource} → ${input.level}`);
      return { ok: true as const };
    });
  },
};
