// CRM mock API (Prompt 10): dashboard, leads, customers (shared with POS), activities, tasks.
import { ApiError, type MockUser } from "./model";
import { delay, requireRoles, requireUser, uid } from "./util";
import { sdb, tx, findByPhone, type DB, type PosCustomer } from "./sales";
import { audit } from "./stock";
import type { AppRole, CrmActivities, CrmTasks } from "../types";
import { buildCrmSeed, CRM_CUSTOMERS, type CrmLead, type CrmProfile, type CrmContact, type CrmEquipment, type CrmAmc, type CrmDoc, type CrmQuoteRef } from "./seed/crm";
import { CRM_ACCESS } from "@/lib/rules/roles";
import { STAGES, OPEN_STAGES, pipeline, topReason, validateMove, equipmentStatus, autoOwner, needsReminder, shares, daysBetween, followupChip, type Stage } from "@/lib/rules/crm";

export type { CrmLead } from "./seed/crm";
interface CrmStore {
  crm_leads?: CrmLead[]; crm_tasks?: CrmTasks[]; crm_activities?: CrmActivities[]; crm_profiles?: CrmProfile[]; crm_contacts?: CrmContact[];
  crm_equipment?: CrmEquipment[]; crm_amc?: CrmAmc[]; crm_docs?: CrmDoc[]; crm_quotes?: CrmQuoteRef[]; crm_v?: number;
}
export type CDB = DB & CrmStore;

export const CRM_DASH: AppRole[] = CRM_ACCESS.dashboard;
export const LEADS: AppRole[] = CRM_ACCESS.leads;
export const CUSTOMERS_VIEW: AppRole[] = CRM_ACCESS.customers;
const CUSTOMERS_EDIT: AppRole[] = ["admin", "sales_manager", "sales_executive"];
const DAY = 86400000;
const nowIso = () => new Date().toISOString();

function seedCrm(db: CDB) {
  if (db.crm_v === 1) return;
  const s = buildCrmSeed();
  const t = nowIso();
  for (const c of CRM_CUSTOMERS) if (!db.customers.some((x) => x.id === c.id)) db.customers.push({ ...c, phone: "[Customer phone]", is_demo: true, created_at: t });
  const existing = db.crm_leads ?? [];
  db.crm_leads = [...existing.filter((l) => !s.leads.some((x) => x.id === l.id)), ...s.leads];
  db.crm_tasks = [...(db.crm_tasks ?? []), ...s.tasks];
  db.crm_activities = s.activities; db.crm_profiles = s.profiles; db.crm_contacts = s.contacts; db.crm_equipment = s.equipment;
  db.crm_amc = s.amc; db.crm_docs = s.docs; db.crm_quotes = s.quotes;
  if (!(db.projects ?? []).some((p) => p.id === "prj-0013")) (db.projects ??= []).push({ id: "prj-0013", number: "PRJ-0013", name: "Greenfield IRP + RO upgrade", customer_id: "cus-greenfield", engineer_id: "u-eng", owner_id: "u-sm", stage: "Procurement", materials: [], issues: [], is_demo: true });
  db.crm_v = 1;
}
export const read = (): CDB => { const db = sdb() as unknown as CDB; if (db.crm_v !== 1) return ctx((d) => d); return db; };
export const ctx = <T>(fn: (db: CDB) => T) => tx((d) => { const db = d as unknown as CDB; seedCrm(db); return fn(db); });

export const isExecOnly = (u: MockUser) => u.roles.includes("sales_executive") && !u.roles.some((r) => ["admin", "sales_manager"].includes(r));
const leadScope = (u: MockUser, db: CDB) => (db.crm_leads ?? []).filter((l) => !isExecOnly(u) || l.owner_id === u.id);
const custScope = (u: MockUser, db: CDB) => {
  const profiles = db.crm_profiles ?? [];
  return db.customers.filter((c) => !c.is_walk_in).filter((c) => {
    if (!isExecOnly(u)) return true;
    const p = profiles.find((x) => x.customer_id === c.id);
    return (p?.owner_id ?? c.owner_id) === u.id;
  });
};
export const userName = (db: CDB, id?: string) =>
  db.users.find((u) => u.id === id)?.full_name ?? (db as unknown as { hr_employees?: Array<{ id: string; full_name: string }> }).hr_employees?.find((e) => e.id === id)?.full_name;
export const shortName = (n?: string) => { if (!n) return "Unassigned"; const [a, b] = n.split(" "); return b ? `${a} ${b[0]}.` : a!; };
export const branchName = (db: CDB, id?: string) => { const n = db.branches?.find((b) => b.id === id)?.name ?? (id === "br-ctg" ? "Chattogram" : "Dhaka"); return /chatt?ogram|ctg/i.test(n) ? "Chattogram" : /dhaka/i.test(n) ? "Dhaka" : n; };
const in30 = (iso?: string, from = 0, to = 30) => { if (!iso) return false; const d = (Date.now() - new Date(iso).getTime()) / DAY; return d >= from && d < to; };

function leadView(db: CDB, l: CrmLead) {
  const owner = userName(db, l.owner_id);
  return { ...l, stage: (l.stage ?? "New") as Stage, owner_name: owner ?? "Unassigned", owner_short: shortName(owner), branch_name: branchName(db, l.branch_id), chip: followupChip(l.next_followup_at, new Date(), l.next_label) };
}
export type LeadView = ReturnType<typeof leadView>;

function lifetime(db: CDB, customer_id: string) {
  const inv = db.sales_invoices.filter((i) => i.customer_id === customer_id).reduce((a, i) => a + i.total, 0);
  return (db.crm_profiles?.find((p) => p.customer_id === customer_id)?.prior_value ?? 0) + inv;
}
function nextService(db: CDB, customer_id: string) {
  const now = new Date();
  const items = [
    ...(db.crm_equipment ?? []).filter((e) => e.customer_id === customer_id && e.next_due_on).map((e) => ({ title: e.task_title ?? e.name, due: e.next_due_on! })),
    ...(db.crm_amc ?? []).filter((a) => a.customer_id === customer_id).map((a) => ({ title: a.title, due: a.ends_on })),
  ].filter((x) => daysBetween(now, new Date(x.due)) >= -30).sort((a, b) => a.due.localeCompare(b.due));
  const n = items[0];
  return n ? { ...n, days: daysBetween(now, new Date(n.due)) } : undefined;
}
function customerRow(db: CDB, c: PosCustomer) {
  const p = db.crm_profiles?.find((x) => x.customer_id === c.id);
  const amc = (db.crm_amc ?? []).find((a) => a.customer_id === c.id);
  const owner = userName(db, p?.owner_id ?? c.owner_id);
  return {
    id: c.id, name: c.name, city: c.city, phone: c.phone, email: c.email, industry: p?.industry ?? "Other", branch_id: p?.branch_id ?? "br-dhk", branch_name: branchName(db, p?.branch_id),
    owner_id: p?.owner_id ?? c.owner_id, owner_name: owner ?? "Unassigned", status: p?.status ?? "Active", lifetime: lifetime(db, c.id),
    open_quotes: (db.crm_quotes ?? []).filter((q) => q.customer_id === c.id && q.status === "Sent").length, next_service: nextService(db, c.id),
    amc: amc ? (new Date(amc.ends_on).getTime() > Date.now() ? "Active" : "Expired") : "None",
  };
}
export type CustomerRow = ReturnType<typeof customerRow>;

export const crm = {
  async dashboard(input: { branch?: string } = {}) {
    await delay();
    const u = requireRoles(CRM_DASH);
    const db = read();
    const now = new Date();
    const br = (x?: string) => !input.branch || x === input.branch;
    const leads = leadScope(u, db).filter((l) => br(l.branch_id));
    const tasks = (db.crm_tasks ?? []).filter((t) => t.status !== "Done" && (!isExecOnly(u) || t.assignee_id === u.id));
    const p = pipeline(leads);
    const new30 = leads.filter((l) => in30(l.created_at)).length;
    const newPrev = leads.filter((l) => in30(l.created_at, 30, 60)).length;
    const won30 = leads.filter((l) => l.stage === "Won" && in30(l.won_at));
    const quoting = leads.filter((l) => l.stage === "Quotation sent" || l.stage === "Negotiation");
    const overdue = tasks.filter((t) => daysBetween(now, new Date(t.due_at)) < 0);
    const today = tasks.filter((t) => daysBetween(now, new Date(t.due_at)) === 0).sort((a, b) => a.due_at.localeCompare(b.due_at));
    const srcCounts = new Map<string, number>();
    for (const l of leads) srcCounts.set(l.source ?? "Other", (srcCounts.get(l.source ?? "Other") ?? 0) + 1);
    const months = [...Array(6)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1); return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString("en-GB", { month: "short" }), value: 0 }; });
    for (const l of leads) if (l.stage === "Won" && l.won_at) { const d = new Date(l.won_at); const m = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`); if (m) m.value += (l.expected_value ?? 0) / 1e7; }
    const upcoming = [
      ...(db.crm_equipment ?? []).filter((e) => needsReminder(e.next_due_on, now)).map((e) => ({ title: e.task_title ?? e.name, customer: db.customers.find((c) => c.id === e.customer_id)?.name ?? "", customer_id: e.customer_id, days: daysBetween(now, new Date(e.next_due_on!)), kind: "service" as const })),
      ...(db.crm_amc ?? []).filter((a) => needsReminder(a.ends_on, now)).map((a) => ({ title: a.title, customer: db.customers.find((c) => c.id === a.customer_id)?.name ?? "", customer_id: a.customer_id, days: daysBetween(now, new Date(a.ends_on)), kind: "amc" as const })),
    ].filter((x) => x.days >= -7).sort((a, b) => a.days - b.days).slice(0, 5);
    return {
      first_name: u.full_name.split(" ")[0] ?? u.full_name,
      summary: { due_today: today.length, waiting: quoting.filter((l) => l.stage === "Quotation sent").length, renewals: upcoming.filter((x) => x.kind === "amc").length },
      kpi: {
        new_leads: new30, new_change: newPrev ? Math.round(((new30 - newPrev) / newPrev) * 100) : null,
        open_quotes: quoting.length, pipeline_value: p.open_value, won: won30.length, won_value: won30.reduce((a, l) => a + (l.expected_value ?? 0), 0), overdue: overdue.length,
      },
      pipeline: p.columns.filter((c) => c.stage !== "Lost").map((c) => ({ stage: c.stage, count: c.stage === "Won" ? won30.length : c.count })),
      sources: shares([...srcCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)).slice(0, 6),
      revenue: months.map((m) => ({ month: m.label, value: Math.round(m.value * 100) / 100 })),
      today: today.slice(0, 6).map((t) => ({ ...t, link: t.customer_id ? { customer_id: t.customer_id } : t.lead_id ? { lead_id: t.lead_id } : {} })),
      recent: leads.filter((l) => l.stage && OPEN_STAGES.includes(l.stage as Stage)).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")).slice(0, 5).map((l) => leadView(db, l)),
      upcoming,
    };
  },
  /** Idempotent: consumable and AMC reminders 30 days ahead; returns created count and overdue count. */
  async generateReminders() {
    await delay(50, 120);
    requireUser();
    const now = new Date();
    return ctx((db) => {
      const tasks = (db.crm_tasks ??= []);
      let created = 0;
      const owner = (cid: string) => db.crm_profiles?.find((p) => p.customer_id === cid)?.owner_id;
      for (const e of db.crm_equipment ?? []) {
        if (!needsReminder(e.next_due_on, now)) continue;
        const key = `eq:${e.id}:${e.next_due_on!.slice(0, 10)}`;
        if (tasks.some((t) => t.auto_key === key)) continue;
        const who = owner(e.customer_id);
        tasks.push({ id: uid("task"), title: `${e.task_title ?? "Service"}: ${db.customers.find((c) => c.id === e.customer_id)?.name ?? ""}`, type: "Visit", due_at: new Date(new Date(e.next_due_on!).getTime() - 3 * DAY).toISOString(), customer_id: e.customer_id, equipment_id: e.id, status: "Open", auto_key: key, created_at: nowIso(), ...(who ? { assignee_id: who } : {}) });
        created++;
      }
      for (const a of db.crm_amc ?? []) {
        if (!needsReminder(a.ends_on, now)) continue;
        const key = `amc:${a.id}:${a.ends_on.slice(0, 10)}`;
        if (tasks.some((t) => t.auto_key === key) || tasks.some((t) => t.customer_id === a.customer_id && t.type === "Renewal" && t.status === "Open")) continue;
        const who = owner(a.customer_id);
        tasks.push({ id: uid("task"), title: `AMC renewal call: ${db.customers.find((c) => c.id === a.customer_id)?.name ?? ""}`, type: "Renewal", due_at: new Date(new Date(a.ends_on).getTime() - 7 * DAY).toISOString(), customer_id: a.customer_id, contract_id: a.id, status: "Open", auto_key: key, created_at: nowIso(), ...(who ? { assignee_id: who } : {}) });
        created++;
      }
      const overdue = tasks.filter((t) => t.status !== "Done" && daysBetween(now, new Date(t.due_at)) < 0).length;
      return { created, overdue };
    });
  },
};

export interface LeadInput { company: string; contact_person?: string; phone: string; email?: string; source?: string; product_interest?: string; branch?: string; expected_capacity?: string; expected_value?: number; assign_to?: string }

function createLead(db: CDB, u: MockUser, v: LeadInput) {
  if (!v.company?.trim()) throw new ApiError("invalid", "Company is required.");
  if (!v.phone?.trim() || v.phone.replace(/\D/g, "").length < 6) throw new ApiError("invalid", "Enter a phone or WhatsApp number.");
  const branch_id = v.branch === "Chattogram" || v.branch === "br-ctg" ? "br-ctg" : "br-dhk";
  let owner = v.assign_to && v.assign_to !== "auto" ? v.assign_to : autoOwner(branch_id, v.product_interest, db.users.filter((x) => x.is_active));
  if (isExecOnly(u)) owner = u.id;
  const t = nowIso(), id = uid("lead"), due = new Date(Date.now() + DAY).toISOString();
  const l: CrmLead = { id, company: v.company.trim(), phone: v.phone.trim(), source: v.source || "Phone", stage: "New", branch_id, created_by: u.id, created_at: t, updated_at: t, stage_changed_at: t, next_followup_at: due };
  if (v.contact_person) l.contact_person = v.contact_person; if (v.email) l.email = v.email; if (v.product_interest) l.product_interest = v.product_interest;
  if (v.expected_capacity) l.expected_capacity = v.expected_capacity; if (v.expected_value) l.expected_value = v.expected_value; if (owner) l.owner_id = owner;
  (db.crm_leads ??= []).push(l);
  (db.crm_tasks ??= []).push({ id: uid("task"), title: `Call within 24h: ${l.company}`, type: "Call", due_at: due, lead_id: id, status: "Open", created_by: u.id, created_at: t, ...(owner ? { assignee_id: owner } : {}) });
  return l;
}

function getLead(db: CDB, u: MockUser, id: string) {
  const l = (db.crm_leads ?? []).find((x) => x.id === id);
  if (!l || (isExecOnly(u) && l.owner_id !== u.id)) throw new ApiError("not_found", "Lead not found.");
  return l;
}

export const leads = {
  async list(input: { source?: string | undefined; product?: string | undefined; owner?: string | undefined; branch?: string | undefined } = {}) {
    await delay();
    const u = requireRoles(LEADS);
    const db = read();
    const rows = leadScope(u, db).filter((l) => (!input.source || l.source === input.source) && (!input.product || l.product_interest === input.product) && (!input.owner || l.owner_id === input.owner) && (!input.branch || l.branch_id === input.branch));
    const p = pipeline(rows);
    const lost30 = rows.filter((l) => l.stage === "Lost" && in30(l.lost_at));
    const visible = rows.filter((l) => (l.stage !== "Won" && l.stage !== "Lost") || in30(l.won_at ?? l.lost_at ?? l.stage_changed_at));
    return {
      rows: visible.map((l) => leadView(db, l)).sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? "")),
      columns: STAGES.map((s) => { const c = pipeline(visible).columns.find((x) => x.stage === s)!; return c; }),
      kpi: { open: p.open_count, value: p.open_value, won: rows.filter((l) => l.stage === "Won" && in30(l.won_at)).length, lost: lost30.length, top_reason: topReason(lost30.map((l) => l.lost_reason)) },
      filters: {
        sources: [...new Set(rows.map((l) => l.source).filter(Boolean))] as string[],
        products: [...new Set(rows.filter((l) => l.stage !== "Won" && l.stage !== "Lost").map((l) => l.product_interest).filter(Boolean))] as string[],
        owners: db.users.filter((x) => x.is_active && x.roles.some((r) => ["sales_manager", "sales_executive", "engineer"].includes(r))).map((x) => ({ id: x.id, name: x.full_name })),
        branches: (db.branches ?? []).map((b) => ({ id: b.id, name: branchName(db, b.id) })),
      },
      exec_only: isExecOnly(u),
    };
  },
  async get(input: { id: string }) {
    await delay();
    const u = requireRoles(LEADS);
    const db = read();
    const l = getLead(db, u, input.id);
    return {
      lead: leadView(db, l),
      activities: (db.crm_activities ?? []).filter((a) => a.lead_id === l.id || (l.customer_id && a.customer_id === l.customer_id)).sort((a, b) => (b.occurred_at ?? "").localeCompare(a.occurred_at ?? "")).map((a) => ({ ...a, by: shortName(userName(db, a.user_id)) })),
      tasks: (db.crm_tasks ?? []).filter((t) => t.lead_id === l.id).sort((a, b) => a.due_at.localeCompare(b.due_at)),
      quotes: (db.crm_quotes ?? []).filter((q) => l.customer_id && q.customer_id === l.customer_id),
      surveys: (db.crm_activities ?? []).filter((a) => a.type === "visit" && (a.lead_id === l.id || (l.customer_id && a.customer_id === l.customer_id))).map((a) => ({ id: a.id, title: a.title, at: a.occurred_at })),
    };
  },
  async create(input: LeadInput) {
    await delay();
    const u = requireRoles(LEADS);
    return ctx((db) => { const l = createLead(db, u, input); audit(db, u, "lead_create", "crm_leads", l.company); return { id: l.id }; });
  },
  async update(input: { id: string; patch: Partial<Pick<CrmLead, "company" | "contact_person" | "phone" | "email" | "product_interest" | "expected_value" | "expected_capacity" | "owner_id" | "next_followup_at" | "notes">> }) {
    await delay();
    const u = requireRoles(LEADS);
    return ctx((db) => {
      const l = getLead(db, u, input.id);
      if (isExecOnly(u)) delete input.patch.owner_id;
      Object.assign(l, input.patch, { updated_at: nowIso() });
      if (input.patch.next_followup_at) delete l.next_label;
      return { id: l.id };
    });
  },
  async moveStage(input: { id: string; stage: Stage; lost_reason?: string }) {
    await delay(80, 160);
    const u = requireRoles(LEADS);
    const err = validateMove(input.stage, input.lost_reason);
    if (err) throw new ApiError("invalid", err);
    return ctx((db) => {
      const l = getLead(db, u, input.id);
      const from = l.stage ?? "New";
      if (from === input.stage) return { id: l.id, stage: from };
      const t = nowIso();
      l.stage = input.stage; l.stage_changed_at = t; l.updated_at = t;
      if (input.stage === "Won") { l.won_at = t; delete l.lost_at; delete l.lost_reason; }
      else if (input.stage === "Lost") { l.lost_at = t; l.lost_reason = input.lost_reason!; delete l.won_at; }
      else { delete l.won_at; delete l.lost_at; delete l.lost_reason; }
      (db.crm_activities ??= []).push({ id: uid("act"), lead_id: l.id, ...(l.customer_id ? { customer_id: l.customer_id } : {}), type: "system", title: `Stage: ${from} → ${input.stage}`, ...(input.lost_reason ? { outcome: `Lost reason: ${input.lost_reason}` } : {}), occurred_at: t, user_id: u.id, created_at: t });
      if (input.stage === "Won" || input.stage === "Lost") (db.crm_tasks ?? []).filter((x) => x.lead_id === l.id && x.status === "Open").forEach((x) => { x.status = "Done"; x.done_at = t; });
      audit(db, u, "lead_stage", "crm_leads", `${l.company}: ${from} → ${input.stage}`);
      return { id: l.id, stage: input.stage };
    });
  },
  async markLost(input: { id: string; reason: string }) { return leads.moveStage({ id: input.id, stage: "Lost", lost_reason: input.reason }); },
  async convertToCustomer(input: { id: string }) {
    await delay();
    const u = requireRoles(LEADS);
    return ctx((db) => {
      const l = getLead(db, u, input.id);
      if (l.customer_id && db.customers.some((c) => c.id === l.customer_id)) return { customer_id: l.customer_id, created: false };
      const id = uid("cus"), t = nowIso();
      const owner = l.owner_id ?? u.id;
      db.customers.push({ id, name: l.company, credit_limit: 0, customer_type: "Corporate", city: branchName(db, l.branch_id), owner_id: owner, created_at: t, ...(l.phone ? { phone: l.phone } : {}), ...(l.email ? { email: l.email } : {}) });
      (db.crm_profiles ??= []).push({ customer_id: id, industry: "Other", branch_id: l.branch_id ?? "br-dhk", owner_id: owner, status: "Active", prior_value: 0 });
      if (l.contact_person) (db.crm_contacts ??= []).push({ id: uid("ct"), customer_id: id, name: l.contact_person, title: "Primary contact", is_primary: true, ...(l.phone ? { phone: l.phone } : {}) });
      l.customer_id = id; l.updated_at = t;
      (db.crm_activities ?? []).filter((a) => a.lead_id === l.id).forEach((a) => { a.customer_id = id; });
      audit(db, u, "lead_convert", "customers", l.company);
      return { customer_id: id, created: true };
    });
  },
  /** Rows already mapped to lead fields. Invalid rows are reported, valid ones created in one transaction. */
  async import(input: { rows: LeadInput[] }) {
    await delay();
    const u = requireRoles(LEADS);
    const errors: { row: number; message: string }[] = [];
    input.rows.forEach((r, i) => { if (!r.company?.trim()) errors.push({ row: i + 2, message: "Company is missing." }); else if (!r.phone || r.phone.replace(/\D/g, "").length < 6) errors.push({ row: i + 2, message: "Phone is missing." }); });
    const ok = input.rows.filter((_, i) => !errors.some((e) => e.row === i + 2));
    const created = ok.length ? ctx((db) => { const n = ok.map((r) => createLead(db, u, { ...r, source: r.source || "Phone" })).length; audit(db, u, "lead_import", "crm_leads", `${n} leads imported`); return n; }) : 0;
    return { created, errors };
  },
};

export interface CustomerInput { name: string; industry?: string; branch_id?: string; phone?: string; email?: string; city?: string; owner_id?: string }

function getCustomer(db: CDB, u: MockUser, id: string) {
  const c = custScope(u, db).find((x) => x.id === id);
  if (!c) throw new ApiError("not_found", "Customer not found.");
  return c;
}

export const customers = {
  async list(input: { industry?: string | undefined; branch?: string | undefined; owner?: string | undefined; amc?: string | undefined; q?: string | undefined } = {}) {
    await delay();
    const u = requireRoles(CUSTOMERS_VIEW);
    const db = read();
    const rows = custScope(u, db).map((c) => customerRow(db, c)).filter((r) => (!input.industry || r.industry === input.industry) && (!input.branch || r.branch_id === input.branch) && (!input.owner || r.owner_id === input.owner) && (!input.amc || r.amc === input.amc) && (!input.q || r.name.toLowerCase().includes(input.q.toLowerCase())));
    return {
      rows: rows.sort((a, b) => b.lifetime - a.lifetime),
      industries: [...new Set((db.crm_profiles ?? []).map((p) => p.industry))].sort(),
      owners: db.users.filter((x) => x.roles.some((r) => ["sales_manager", "sales_executive", "engineer"].includes(r))).map((x) => ({ id: x.id, name: x.full_name })),
      branches: (db.branches ?? []).map((b) => ({ id: b.id, name: branchName(db, b.id) })),
      can_edit: u.roles.some((r) => CUSTOMERS_EDIT.includes(r)),
    };
  },
  async get(input: { id: string }) {
    await delay();
    const u = requireRoles(CUSTOMERS_VIEW);
    const db = read();
    const c = getCustomer(db, u, input.id);
    const row = customerRow(db, c);
    const now = new Date();
    const projects = (db.projects ?? []).filter((p) => p.customer_id === c.id);
    return {
      ...row, address: c.address,
      contacts: (db.crm_contacts ?? []).filter((x) => x.customer_id === c.id).sort((a, b) => Number(!!b.is_primary) - Number(!!a.is_primary)),
      equipment: (db.crm_equipment ?? []).filter((x) => x.customer_id === c.id).map((e) => ({ ...e, status: equipmentStatus(e.next_due_on, now) })),
      amc_contracts: (db.crm_amc ?? []).filter((x) => x.customer_id === c.id),
      documents: (db.crm_docs ?? []).filter((x) => x.customer_id === c.id).sort((a, b) => b.at.localeCompare(a.at)),
      quotations: [
        ...(db.crm_quotes ?? []).filter((q) => q.customer_id === c.id).map((q) => ({ id: q.id, number: q.number, version: q.version, total: q.total, status: q.status as string, at: q.sent_at })),
        ...(db.quotations ?? []).filter((q) => q.customer_id === c.id).map((q) => ({ id: q.id, number: q.number, version: 1, total: q.lines.reduce((a, l) => a + l.qty * l.price, 0) + q.service, status: q.status as string, at: q.accepted_at })),
      ],
      projects: projects.map((p) => ({ id: p.id, number: p.number, name: p.name, stage: p.stage })),
      active_projects: projects.filter((p) => !/handed|closed|complete/i.test(p.stage)),
      invoices: db.sales_invoices.filter((i) => i.customer_id === c.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((i) => ({ id: i.id, number: i.number, date: i.created_at, total: i.total, due: Math.max(0, i.total - i.paid) })),
      activities: (db.crm_activities ?? []).filter((a) => a.customer_id === c.id).sort((a, b) => (b.occurred_at ?? "").localeCompare(a.occurred_at ?? "")).map((a) => ({ ...a, by: shortName(userName(db, a.user_id)) })),
      tasks: (db.crm_tasks ?? []).filter((t) => t.customer_id === c.id && t.status !== "Done"),
      can_edit: u.roles.some((r) => CUSTOMERS_EDIT.includes(r)),
    };
  },
  async create(input: CustomerInput) {
    await delay();
    const u = requireRoles(CUSTOMERS_EDIT);
    if (!input.name?.trim()) throw new ApiError("invalid", "Customer name is required.");
    return ctx((db) => {
      if (db.customers.some((c) => c.name.toLowerCase() === input.name.trim().toLowerCase())) throw new ApiError("duplicate", "A customer with this name already exists.");
      const same = findByPhone(db as unknown as DB, input.phone);
      if (same) throw new ApiError("duplicate", `${same.name} already has this mobile number. Open that customer instead of adding a new one.`);
      const id = uid("cus"), owner = isExecOnly(u) ? u.id : input.owner_id || u.id;
      db.customers.push({ id, name: input.name.trim(), credit_limit: 0, customer_type: "Corporate", owner_id: owner, created_at: nowIso(), ...(input.phone ? { phone: input.phone } : {}), ...(input.email ? { email: input.email } : {}), ...(input.city ? { city: input.city } : {}) });
      (db.crm_profiles ??= []).push({ customer_id: id, industry: input.industry || "Other", branch_id: input.branch_id || "br-dhk", owner_id: owner, status: "Prospect", prior_value: 0 });
      audit(db, u, "customer_create", "customers", input.name);
      return { id };
    });
  },
  async update(input: { id: string; patch: Partial<CustomerInput> }) {
    await delay();
    const u = requireRoles(CUSTOMERS_EDIT);
    return ctx((db) => {
      const c = getCustomer(db, u, input.id);
      const { industry, branch_id, owner_id, ...rest } = input.patch;
      Object.assign(c, rest);
      const p = db.crm_profiles?.find((x) => x.customer_id === c.id);
      if (p) Object.assign(p, { ...(industry ? { industry } : {}), ...(branch_id ? { branch_id } : {}), ...(owner_id && !isExecOnly(u) ? { owner_id } : {}) });
      return { id: c.id };
    });
  },
  async merge(_input: { keep_id: string; merge_id: string }) {
    await delay();
    requireRoles(["admin"]);
    throw new ApiError("not_supported", "Merging customers comes with the Phase 2 database.");
  },
  async addContact(input: { customer_id: string; name: string; title: string; phone?: string; email?: string }) {
    await delay();
    const u = requireRoles(CUSTOMERS_EDIT);
    if (!input.name?.trim()) throw new ApiError("invalid", "Contact name is required.");
    return ctx((db) => { getCustomer(db, u, input.customer_id); const id = uid("ct"); (db.crm_contacts ??= []).push({ id, customer_id: input.customer_id, name: input.name.trim(), title: input.title || "Contact", ...(input.phone ? { phone: input.phone } : {}), ...(input.email ? { email: input.email } : {}) }); return { id }; });
  },
  async addDocument(input: { customer_id: string; name: string; url: string }) {
    await delay();
    const u = requireRoles(CUSTOMERS_EDIT);
    return ctx((db) => { getCustomer(db, u, input.customer_id); const id = uid("doc"); (db.crm_docs ??= []).push({ id, customer_id: input.customer_id, name: input.name, url: input.url, at: nowIso(), by_name: u.full_name }); return { id }; });
  },
  async exportCsv() {
    const r = await customers.list();
    const head = ["Customer", "Industry", "Branch", "Account owner", "Lifetime value", "Open quotations", "Next service", "Status"];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    return [head, ...r.rows.map((x) => [x.name, x.industry, x.branch_name, x.owner_name, x.lifetime, x.open_quotes, x.next_service ? `${x.next_service.title} (${x.next_service.days} days)` : "", x.status])].map((row) => row.map(esc).join(",")).join("\n");
  },
};

export const activities = {
  async log(input: { entity: "lead" | "customer"; entity_id: string; type: NonNullable<CrmActivities["type"]>; title?: string; note?: string; next_task?: { title: string; due_at: string; type?: CrmTasks["type"] } }) {
    await delay();
    const u = requireUser();
    if (!input.note?.trim() && !input.title?.trim()) throw new ApiError("invalid", "Write what happened.");
    return ctx((db) => {
      let lead_id: string | undefined, customer_id: string | undefined;
      if (input.entity === "lead") { requireRoles(LEADS); const l = getLead(db, u, input.entity_id); lead_id = l.id; customer_id = l.customer_id; l.updated_at = nowIso(); }
      else { requireRoles(CUSTOMERS_VIEW); customer_id = getCustomer(db, u, input.entity_id).id; }
      const t = nowIso();
      const label: Record<string, string> = { call: "Call", visit: "Visit", email: "Email", whatsapp: "WhatsApp message", meeting: "Meeting", note: "Note", system: "Update" };
      const a: CrmActivities = { id: uid("act"), type: input.type, title: input.title?.trim() || label[input.type] || "Note", occurred_at: t, user_id: u.id, created_at: t, ...(input.note ? { body: input.note.trim() } : {}), ...(lead_id ? { lead_id } : {}), ...(customer_id ? { customer_id } : {}) };
      (db.crm_activities ??= []).push(a);
      if (input.next_task?.title) {
        (db.crm_tasks ??= []).push({ id: uid("task"), title: input.next_task.title, type: input.next_task.type ?? "Call", due_at: input.next_task.due_at, assignee_id: u.id, status: "Open", created_by: u.id, created_at: t, ...(lead_id ? { lead_id } : {}), ...(customer_id ? { customer_id } : {}) });
        if (lead_id) { const l = db.crm_leads!.find((x) => x.id === lead_id)!; l.next_followup_at = input.next_task.due_at; delete l.next_label; }
      }
      return a;
    });
  },
};

export const tasks = {
  async list(input: { view?: "week" | "list"; owner?: string; status?: "Open" | "Done" } = {}) {
    await delay();
    const u = requireUser();
    const db = read();
    const own = isExecOnly(u) || !u.roles.some((r) => ["admin", "sales_manager"].includes(r));
    return (db.crm_tasks ?? [])
      .filter((t) => (own ? t.assignee_id === u.id : !input.owner || t.assignee_id === input.owner) && (!input.status || (t.status ?? "Open") === input.status))
      .filter((t) => input.view !== "week" || Math.abs(daysBetween(new Date(), new Date(t.due_at))) <= 7)
      .sort((a, b) => a.due_at.localeCompare(b.due_at))
      .map((t) => ({ ...t, assignee: shortName(userName(db, t.assignee_id)), lead: t.lead_id ? db.crm_leads?.find((l) => l.id === t.lead_id)?.company : undefined, customer: t.customer_id ? db.customers.find((c) => c.id === t.customer_id)?.name : undefined }));
  },
  async create(input: { title: string; due_at: string; type?: CrmTasks["type"]; lead_id?: string; customer_id?: string; assignee_id?: string; note?: string }) {
    await delay();
    const u = requireUser();
    if (!input.title?.trim()) throw new ApiError("invalid", "Task title is required.");
    return ctx((db) => { const id = uid("task"); (db.crm_tasks ??= []).push({ id, title: input.title.trim(), type: input.type ?? "Call", due_at: input.due_at, assignee_id: isExecOnly(u) ? u.id : input.assignee_id ?? u.id, status: "Open", created_by: u.id, created_at: nowIso(), ...(input.lead_id ? { lead_id: input.lead_id } : {}), ...(input.customer_id ? { customer_id: input.customer_id } : {}), ...(input.note ? { note: input.note } : {}) }); return { id }; });
  },
  async update(input: { id: string; status?: "Open" | "Done"; due_at?: string }) {
    await delay(60, 140);
    const u = requireUser();
    return ctx((db) => {
      const t = db.crm_tasks?.find((x) => x.id === input.id);
      if (!t || (!u.roles.some((r) => ["admin", "sales_manager"].includes(r)) && t.assignee_id !== u.id)) throw new ApiError("not_found", "Task not found.");
      if (input.status) { t.status = input.status; if (input.status === "Done") t.done_at = nowIso(); else delete t.done_at; }
      if (input.due_at) t.due_at = input.due_at;
      return { id: t.id };
    });
  },
};
