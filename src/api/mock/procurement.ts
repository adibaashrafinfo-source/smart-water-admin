// api.procurement.*: purchase requests, PO approval, import shipments (LC), goods-receiving list, suppliers and the overview.
// Purchase orders, GRN and landed cost stay in stock.ts; this file adds the steps around them.
import { ApiError, type AuditLog } from "./model";
import { delay, requireRoles, requireUser, uid } from "./util";
import { sdb, tx, type DB } from "./sales";
import { goods, poView, purchases, assertPoApproved } from "./stock";
import type { PurchaseOrder } from "./inventory-model";
import { round2 } from "@/lib/rules/money";
import { landedCost } from "@/lib/rules/stock";
import {
  DEFAULT_PO_APPROVAL_LIMIT, EMPTY_SHIPMENT_CHARGES, SHIPMENT_STAGES, etaFlag, lcFlag, nextStage, poStatusForStage, shipmentCostTotal, stageIndex, toPoCharges,
  type ShipmentCharges, type ShipmentStage,
} from "@/lib/rules/procurement";

const STAFF = ["admin", "store_manager", "accounts"] as const;       // see the Procurement screens
const ASK = ["admin", "store_manager", "engineer", "accounts", "sales_manager"] as const; // may raise a purchase request
const BUY = ["admin", "store_manager"] as const;                       // raise orders, track shipments, receive goods

export interface RequestLine { id: string; product_id?: string | undefined; name: string; qty: number; unit: string; note?: string | undefined }
export interface PurchaseRequest {
  id: string; number: string; requested_by: string; requester_name: string; for_label: string; project_id?: string | undefined; needed_by?: string | undefined;
  urgency: "Normal" | "Urgent"; note?: string | undefined; lines: RequestLine[]; status: "Pending" | "Approved" | "Rejected" | "Ordered";
  decided_by?: string | undefined; decided_at?: string | undefined; decision_note?: string | undefined; po_id?: string | undefined; po_number?: string | undefined;
  created_at: string; is_demo?: boolean | undefined;
}
export interface Shipment {
  id: string; number: string; po_id: string; lc_number?: string | undefined; lc_bank?: string | undefined; lc_amount?: number | undefined; lc_open_date?: string | undefined; lc_expiry?: string | undefined;
  invoice_no?: string | undefined; bl_no?: string | undefined; vessel?: string | undefined; port_from?: string | undefined; port_to?: string | undefined; etd?: string | undefined; eta?: string | undefined;
  stage: ShipmentStage; stage_dates: Partial<Record<ShipmentStage, string>>; charges: ShipmentCharges; docs: { url: string; filename: string; name: string }[]; notes?: string | undefined;
  created_at: string; updated_at: string; is_demo?: boolean | undefined;
}
type PDB = DB & { proc_requests: PurchaseRequest[]; proc_shipments: Shipment[]; proc_v?: number };

const nowIso = () => new Date().toISOString();
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const audit = (db: PDB, u: { id: string; full_name: string }, action: string, summary: string, entity_id?: string) => {
  const row: AuditLog = { id: uid("al"), actor_id: u.id, actor_name: u.full_name, action, entity: "procurement", summary, created_at: nowIso(), ...(entity_id ? { entity_id } : {}) };
  db.audit_log.unshift(row);
};
const nextNo = (prefix: string, existing: string[]) => `${prefix}-${String(existing.reduce((a, n) => Math.max(a, Number(n.replace(/\D/g, "")) || 0), 0) + 1).padStart(4, "0")}`;
const limitOf = (db: DB) => db.company.po_approval_limit ?? DEFAULT_PO_APPROVAL_LIMIT;
const isAdmin = (u: { roles: string[] }) => u.roles.includes("admin");

/** Demo requests and import shipments, created once next to the demo purchase orders. */
export function seedProcurement(db: PDB) {
  if (db.proc_v === 1) return;
  db.proc_requests ??= []; db.proc_shipments ??= [];
  const t = nowIso();
  const p = (sku: string) => db.products.find((x) => x.sku === sku);
  const line = (sku: string, qty: number, note?: string): RequestLine | null => { const x = p(sku); return x ? { id: uid("prl"), product_id: x.id, name: x.name, qty, unit: x.unit ?? "Piece", ...(note ? { note } : {}) } : null; };
  const mk = (ls: Array<RequestLine | null>) => ls.filter((l): l is RequestLine => !!l);
  const reqs: Array<Omit<PurchaseRequest, "id" | "number" | "created_at">> = [
    { requested_by: "u-eng", requester_name: "Nusrat Jahan", for_label: "Project: Greenfield RO upgrade", urgency: "Urgent", needed_by: day(14), note: "Membranes needed for installation week.", lines: mk([line("RO-MEM-4040", 6)]), status: "Pending" },
    { requested_by: "u-store", requester_name: "Kamal Hossain", for_label: "Stock: Dhaka warehouse", urgency: "Normal", needed_by: day(30), lines: mk([line("CART-5M-20", 200), line("RESIN-CAT-25", 20)]), status: "Approved", decided_by: "Admin", decided_at: t, decision_note: "Go ahead" },
    { requested_by: "u-store", requester_name: "Kamal Hossain", for_label: "Stock: Chattogram warehouse", urgency: "Normal", lines: mk([line("UV-LAMP-40W", 10)]), status: "Rejected", decided_by: "Admin", decided_at: t, decision_note: "Enough stock for now" },
  ];
  reqs.forEach((r, i) => { if (r.lines.length) db.proc_requests.push({ ...r, id: `pr-${i + 1}`, number: `PR-${String(i + 1).padStart(4, "0")}`, created_at: t, is_demo: true }); });
  const imports = db.purchase_orders.filter((po) => po.is_demo && po.po_type === "Import" && po.status !== "Cancelled").slice(0, 3);
  const stageOf = (s: PurchaseOrder["status"]): ShipmentStage => (s === "Shipped" ? "Shipped" : s === "At customs" ? "Customs clearing" : s === "PO raised" ? "LC opened" : "Delivered");
  imports.forEach((po, i) => {
    const stage = stageOf(po.status);
    const k = stageIndex(stage);
    const dates: Partial<Record<ShipmentStage, string>> = {};
    SHIPMENT_STAGES.forEach((s, j) => { if (j <= k) dates[s] = new Date(Date.now() - (k - j + 1) * 6 * 86400000).toISOString(); });
    db.proc_shipments.push({
      id: `shp-${i + 1}`, number: `SHP-${String(i + 1).padStart(4, "0")}`, po_id: po.id, lc_number: `LC-DHK-2026-0${41 + i}`, lc_bank: "Demo Bank Ltd, Motijheel", lc_amount: goods(po), lc_open_date: day(-40 - i * 5), lc_expiry: stage === "LC opened" ? day(12) : day(40),
      invoice_no: `INV-EXP-${7700 + i}`, bl_no: stage === "LC opened" ? undefined : `BL-CTG-${5500 + i}`, vessel: stage === "LC opened" ? undefined : "MV Demo Star", port_from: "Shanghai", port_to: "Chattogram",
      etd: day(-20 + i * 3), eta: stage === "Delivered" ? day(-5) : day(i === 1 ? -2 : 6 + i * 9), stage, stage_dates: dates,
      charges: stage === "Customs clearing" || stage === "Delivered" ? { freight: 52000, duty: 61000, vat_ait: 24000, cnf: 9000, transport: 4000, other: 0 } : { ...EMPTY_SHIPMENT_CHARGES, freight: 52000 },
      docs: [], created_at: nowIso(), updated_at: nowIso(), is_demo: true,
    });
  });
  db.proc_v = 1;
}

const ctx = <T>(fn: (db: PDB) => T) => tx((d) => { const db = d as PDB; seedProcurement(db); return fn(db); });
const read = (): PDB => { const db = sdb() as PDB; if (db.proc_v !== 1) return ctx((d) => d); return db; };

const num = (v: unknown, label: string) => { const x = Number(v ?? 0); if (!Number.isFinite(x) || x < 0) throw new ApiError("invalid", `${label} must be a number from 0 up.`); return round2(x); };
const date = (v: string | undefined, label: string) => { if (!v) return undefined; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ApiError("invalid", `${label} is not a valid date.`); return v; };

function shipmentView(db: PDB, s: Shipment) {
  const po = db.purchase_orders.find((p) => p.id === s.po_id);
  const eta = etaFlag(s), lc = lcFlag(s);
  return {
    ...structuredClone(s), po_number: po?.number ?? "—", po_status: po?.status ?? "—", supplier: po ? db.suppliers.find((x) => x.id === po.supplier_id)?.name ?? "—" : "—", po_amount: po ? goods(po) : 0,
    cost_total: shipmentCostTotal(s.charges), eta_flag: eta.flag, eta_days: eta.days, lc_flag: lc.flag, lc_days: lc.days, next_stage: nextStage(s.stage),
    products: po ? po.lines.map((l) => db.products.find((p) => p.id === l.product_id)?.name ?? "").filter(Boolean).join(", ") : "",
  };
}

/** After a shipment changes: PO tracker follows the stage, and the charges feed the PO's landed cost (until goods are received). */
function syncPo(db: PDB, s: Shipment) {
  const po = db.purchase_orders.find((p) => p.id === s.po_id);
  if (!po) return;
  const open = ["PO raised", "Shipped", "At customs"].includes(po.status);
  const target = poStatusForStage(s.stage);
  if (open && target && ["PO raised", "Shipped", "At customs"].indexOf(target) >= ["PO raised", "Shipped", "At customs"].indexOf(po.status)) {
    po.status = target;
    if (target === "Shipped" && !po.milestones.shipped) po.milestones.shipped = s.stage_dates["Shipped"] ?? nowIso();
    if (target === "At customs" && !po.milestones.customs) po.milestones.customs = s.stage_dates["Customs clearing"] ?? nowIso();
  }
  if (!["Received", "Received, paid", "Cancelled"].includes(po.status) && po.lines.every((l) => l.received_qty === 0)) {
    po.charges = toPoCharges(s.charges);
    const calc = landedCost(po.lines, po.charges, po.allocation);
    calc.lines.forEach((l, i) => Object.assign(po.lines[i]!, { landed_addon: l.addon, purchase_price: l.purchase_price }));
  }
}

export const procurement = {
  // ---------------------------------------------------------------- overview
  async overview() {
    await delay(); const u = requireRoles([...STAFF]);
    const db = read();
    const limit = limitOf(db);
    const pos = db.purchase_orders.filter((p) => p.status !== "Cancelled").map((p) => poView(db, p));
    const pending = pos.filter((p) => p.approval?.status === "Pending");
    const ships = db.proc_shipments.map((s) => shipmentView(db, s));
    const active = ships.filter((s) => s.stage !== "Delivered");
    const since = Date.now() - 30 * 86400000;
    const bySupplier = new Map<string, number>();
    for (const p of pos) if (new Date(p.date).getTime() >= Date.now() - 365 * 86400000) bySupplier.set(p.supplier, (bySupplier.get(p.supplier) ?? 0) + p.amount);
    return {
      limit, can_approve: isAdmin(u), can_buy: u.roles.some((r) => (BUY as readonly string[]).includes(r)),
      pending_requests: db.proc_requests.filter((r) => r.status === "Pending").length,
      approved_requests: db.proc_requests.filter((r) => r.status === "Approved").length,
      pending_pos: pending.map((p) => ({ id: p.id, number: p.number, supplier: p.supplier, amount: p.amount, requested_by: p.approval?.requested_by ?? "", requested_at: p.approval?.requested_at ?? "" })),
      shipments: { active: active.length, late: active.filter((s) => s.eta_flag === "late").length, lc_warn: active.filter((s) => s.lc_flag === "warn" || s.lc_flag === "expired").length,
        items: active.sort((a, b) => (a.eta ?? "9").localeCompare(b.eta ?? "9")).slice(0, 8).map((s) => ({ id: s.id, number: s.number, po_number: s.po_number, supplier: s.supplier, stage: s.stage, eta: s.eta, eta_flag: s.eta_flag, eta_days: s.eta_days, lc_flag: s.lc_flag, lc_days: s.lc_days })) },
      to_receive: pos.filter((p) => ["PO raised", "Shipped", "At customs", "Part received"].includes(p.status) && p.approval?.status !== "Pending").length,
      payable: round2(pos.reduce((a, p) => a + p.payable, 0)),
      purchases_30: round2(pos.filter((p) => new Date(p.date).getTime() >= since).reduce((a, p) => a + p.amount, 0)),
      by_supplier: [...bySupplier].map(([name, amount]) => ({ name, amount: round2(amount) })).sort((a, b) => b.amount - a.amount).slice(0, 6),
    };
  },

  /** Admin decision on a purchase order above the limit. */
  async decidePo(input: { id: string; approve: boolean; note?: string }) {
    await delay(); const u = requireRoles(["admin"]);
    return ctx((db) => {
      const po = db.purchase_orders.find((p) => p.id === input.id);
      if (!po || po.approval?.status !== "Pending") throw new ApiError("invalid", "This order is not waiting for approval.");
      po.approval = { ...po.approval, status: input.approve ? "Approved" : "Rejected", decided_by: u.full_name, decided_at: nowIso(), ...(input.note?.trim() ? { note: input.note.trim() } : {}) };
      if (!input.approve) po.status = "Cancelled";
      audit(db, u, input.approve ? "po_approve" : "po_reject", `${po.number} ${input.approve ? "approved" : "rejected"} (BDT ${goods(po).toLocaleString("en-IN")})`, po.id);
      return poView(db, po);
    });
  },

  // ---------------------------------------------------------------- purchase requests
  async requestMeta() {
    await delay(60, 120); requireRoles([...ASK]);
    const db = read();
    return {
      products: db.products.filter((p) => !p.deleted_at && p.is_active !== false).map((p) => ({ id: p.id, name: p.name, sku: p.sku, unit: p.unit ?? "Piece" })),
      projects: (db.projects ?? []).map((p) => ({ id: p.id, label: `${p.number} · ${p.name}` })),
      suppliers: db.suppliers.map((s) => ({ id: s.id, name: s.name, type: s.supplier_type ?? "Local" })),
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })),
    };
  },
  /** Products below their reorder level, as ready-made request lines. */
  async lowStock() {
    await delay(); requireRoles([...ASK]);
    const db = read();
    const onHand = new Map<string, number>();
    for (const m of db.stock_movements) onHand.set(m.product_id, (onHand.get(m.product_id) ?? 0) + m.qty);
    return db.products.filter((p) => !p.deleted_at && p.is_active !== false && (p.reorder_level ?? 0) > 0 && (onHand.get(p.id) ?? 0) <= (p.reorder_level ?? 0))
      .map((p) => ({ product_id: p.id, name: p.name, unit: p.unit ?? "Piece", on_hand: onHand.get(p.id) ?? 0, reorder_level: p.reorder_level ?? 0, suggested: Math.max(1, (p.max_stock ?? (p.reorder_level ?? 0) * 3) - (onHand.get(p.id) ?? 0)) }));
  },
  async requests(input: { status?: string } = {}) {
    await delay(); const u = requireRoles([...ASK]);
    const db = read();
    const own = u.roles.includes("engineer") && !u.roles.some((r) => ["admin", "store_manager", "accounts", "sales_manager"].includes(r));
    const rows = db.proc_requests.filter((r) => (!own || r.requested_by === u.id) && (!input.status || r.status === input.status)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { rows: structuredClone(rows), can_decide: u.roles.some((r) => ["admin", "store_manager"].includes(r)), can_order: u.roles.some((r) => (BUY as readonly string[]).includes(r)), own_only: own };
  },
  async requestSave(input: { for_label: string; project_id?: string; needed_by?: string; urgency?: "Normal" | "Urgent"; note?: string; lines: { product_id?: string; name?: string; qty: number; unit?: string; note?: string }[] }) {
    await delay(); const u = requireRoles([...ASK]);
    const lines = (input.lines ?? []).filter((l) => (l.product_id || l.name?.trim()) && Number(l.qty) > 0);
    if (!lines.length) throw new ApiError("invalid", "Add at least one item with a quantity.");
    if (!input.for_label?.trim() && !input.project_id) throw new ApiError("invalid", "Say what it is for (a project or stock).");
    return ctx((db) => {
      const label = input.project_id ? (db.projects ?? []).find((p) => p.id === input.project_id) : undefined;
      const r: PurchaseRequest = {
        id: uid("pr"), number: nextNo("PR", db.proc_requests.map((x) => x.number)), requested_by: u.id, requester_name: u.full_name,
        for_label: label ? `Project: ${label.number} ${label.name}` : input.for_label.trim(), ...(input.project_id ? { project_id: input.project_id } : {}),
        ...(date(input.needed_by, "Needed by") ? { needed_by: input.needed_by! } : {}), urgency: input.urgency === "Urgent" ? "Urgent" : "Normal", ...(input.note?.trim() ? { note: input.note.trim().slice(0, 400) } : {}),
        lines: lines.map((l) => { const p = l.product_id ? db.products.find((x) => x.id === l.product_id) : undefined; return { id: uid("prl"), ...(p ? { product_id: p.id } : {}), name: p?.name ?? l.name!.trim(), qty: Math.round(Number(l.qty)), unit: p?.unit ?? l.unit ?? "Piece", ...(l.note?.trim() ? { note: l.note.trim() } : {}) }; }),
        status: "Pending", created_at: nowIso(),
      };
      db.proc_requests.push(r);
      audit(db, u, "pr_create", `${r.number} by ${u.full_name}: ${r.lines.length} item(s) for ${r.for_label}`, r.id);
      return structuredClone(r);
    });
  },
  async requestDecide(input: { id: string; approve: boolean; note?: string }) {
    await delay(); const u = requireRoles(["admin", "store_manager"]);
    return ctx((db) => {
      const r = db.proc_requests.find((x) => x.id === input.id);
      if (!r) throw new ApiError("not_found", "Request not found.");
      if (r.status !== "Pending") throw new ApiError("invalid", `${r.number} is already ${r.status.toLowerCase()}.`);
      r.status = input.approve ? "Approved" : "Rejected"; r.decided_by = u.full_name; r.decided_at = nowIso(); if (input.note?.trim()) r.decision_note = input.note.trim();
      audit(db, u, input.approve ? "pr_approve" : "pr_reject", `${r.number} ${r.status.toLowerCase()}`, r.id);
      return structuredClone(r);
    });
  },
  /** Approved request -> purchase order (prices come from the dialog). */
  async requestToPo(input: { id: string; supplier_id: string; po_type: "Import" | "Local"; prices: Record<string, number> }) {
    await delay(); requireRoles([...BUY]);
    const db0 = read();
    const r = db0.proc_requests.find((x) => x.id === input.id);
    if (!r) throw new ApiError("not_found", "Request not found.");
    if (r.status !== "Approved") throw new ApiError("invalid", r.status === "Ordered" ? `${r.number} already has an order.` : `Approve ${r.number} first.`);
    const lines = r.lines.filter((l) => l.product_id);
    if (!lines.length) throw new ApiError("invalid", "These items are not in the product list. Add them in Products first, then raise the order.");
    const today = new Date().toISOString().slice(0, 10);
    const po = await purchases.create({
      supplier_id: input.supplier_id, po_type: input.po_type, date: today, ...(r.needed_by ? { expected_date: r.needed_by } : {}),
      lines: lines.map((l) => ({ product_id: l.product_id!, qty: l.qty, supplier_price: Number(input.prices[l.id]) || 0 })),
      charges: { freight: 0, customs: 0, cnf: 0, other: 0 }, allocation: "value", notes: `From ${r.number} (${r.for_label})`,
    });
    const u = requireUser();
    return ctx((db) => {
      const x = db.proc_requests.find((y) => y.id === input.id)!;
      x.status = "Ordered"; x.po_id = po.id; x.po_number = po.number;
      audit(db, u, "pr_to_po", `${x.number} → ${po.number}`, x.id);
      return { po_id: po.id, po_number: po.number, approval: po.approval?.status };
    });
  },

  // ---------------------------------------------------------------- import shipments
  async shipments() {
    await delay(); const u = requireRoles([...STAFF]);
    const db = read();
    return {
      rows: db.proc_shipments.map((s) => shipmentView(db, s)).sort((a, b) => (a.stage === "Delivered" ? 1 : 0) - (b.stage === "Delivered" ? 1 : 0) || (a.eta ?? "9").localeCompare(b.eta ?? "9")),
      pos: db.purchase_orders.filter((p) => p.status !== "Cancelled" && p.status !== "Draft" && !db.proc_shipments.some((s) => s.po_id === p.id)).map((p) => ({ id: p.id, label: `${p.number} · ${db.suppliers.find((s) => s.id === p.supplier_id)?.name ?? ""} · BDT ${goods(p).toLocaleString("en-IN")}`, po_type: p.po_type })),
      stages: [...SHIPMENT_STAGES], can_edit: u.roles.some((r) => (BUY as readonly string[]).includes(r)),
    };
  },
  async shipmentSave(input: { id?: string; po_id?: string; lc_number?: string; lc_bank?: string; lc_amount?: number; lc_open_date?: string; lc_expiry?: string; invoice_no?: string; bl_no?: string; vessel?: string; port_from?: string; port_to?: string; etd?: string; eta?: string; notes?: string; charges?: Partial<ShipmentCharges>; docs?: Shipment["docs"] }) {
    await delay(); const u = requireRoles([...BUY]);
    return ctx((db) => {
      const clean = (s?: string) => s?.trim() || undefined;
      const fields = {
        lc_number: clean(input.lc_number), lc_bank: clean(input.lc_bank), lc_amount: input.lc_amount ? num(input.lc_amount, "LC amount") : undefined, lc_open_date: date(input.lc_open_date, "LC open date"), lc_expiry: date(input.lc_expiry, "LC expiry"),
        invoice_no: clean(input.invoice_no), bl_no: clean(input.bl_no), vessel: clean(input.vessel), port_from: clean(input.port_from), port_to: clean(input.port_to), etd: date(input.etd, "ETD"), eta: date(input.eta, "ETA"), notes: clean(input.notes)?.slice(0, 500),
      };
      const charges = (c?: Partial<ShipmentCharges>): ShipmentCharges => ({ freight: num(c?.freight, "Freight"), duty: num(c?.duty, "Customs duty"), vat_ait: num(c?.vat_ait, "VAT / AIT"), cnf: num(c?.cnf, "C&F"), transport: num(c?.transport, "Transport"), other: num(c?.other, "Other") });
      let s: Shipment;
      if (input.id) {
        const found = db.proc_shipments.find((x) => x.id === input.id);
        if (!found) throw new ApiError("not_found", "Shipment not found.");
        s = found;
        for (const k of Object.keys(fields) as (keyof typeof fields)[]) { delete (s as unknown as Record<string, unknown>)[k]; }
        Object.assign(s, Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)), { updated_at: nowIso() });
        if (input.charges) s.charges = charges(input.charges);
        if (input.docs) s.docs = input.docs.slice(0, 20);
      } else {
        const po = db.purchase_orders.find((p) => p.id === input.po_id);
        if (!po) throw new ApiError("invalid", "Choose the purchase order this shipment belongs to.");
        if (db.proc_shipments.some((x) => x.po_id === po.id)) throw new ApiError("invalid", `${po.number} already has a shipment.`);
        assertPoApproved(po, "track a shipment");
        s = { id: uid("shp"), number: nextNo("SHP", db.proc_shipments.map((x) => x.number)), po_id: po.id, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)), stage: "LC opened", stage_dates: { "LC opened": nowIso() }, charges: charges(input.charges), docs: input.docs ?? [], created_at: nowIso(), updated_at: nowIso() } as Shipment;
        db.proc_shipments.push(s);
      }
      syncPo(db, s);
      audit(db, u, input.id ? "shipment_update" : "shipment_create", `${s.number} ${input.id ? "updated" : "created"}${s.lc_number ? ` (${s.lc_number})` : ""}`, s.id);
      return shipmentView(db, s);
    });
  },
  /** Move a shipment to the next stage (or a chosen later stage). */
  async shipmentStage(input: { id: string; stage?: ShipmentStage }) {
    await delay(); const u = requireRoles([...BUY]);
    return ctx((db) => {
      const s = db.proc_shipments.find((x) => x.id === input.id);
      if (!s) throw new ApiError("not_found", "Shipment not found.");
      const target = input.stage ?? nextStage(s.stage);
      if (!target || stageIndex(target) <= stageIndex(s.stage)) throw new ApiError("invalid", "This shipment is already at the last stage.");
      if (target === "Shipped") { const po = db.purchase_orders.find((p) => p.id === s.po_id); if (po) assertPoApproved(po, "ship it"); }
      s.stage = target; s.stage_dates[target] = nowIso(); s.updated_at = nowIso();
      syncPo(db, s);
      audit(db, u, "shipment_stage", `${s.number} → ${target}`, s.id);
      return shipmentView(db, s);
    });
  },
  async shipmentRemove(input: { id: string }) {
    await delay(); const u = requireRoles(["admin"]);
    return ctx((db) => {
      const s = db.proc_shipments.find((x) => x.id === input.id);
      if (!s) throw new ApiError("not_found", "Shipment not found.");
      db.proc_shipments = db.proc_shipments.filter((x) => x.id !== s.id);
      audit(db, u, "shipment_delete", `${s.number} deleted`, s.id);
      return { ok: true as const };
    });
  },

  // ---------------------------------------------------------------- goods receiving
  /** Orders that can still be received, with what is left on every line. */
  async receiving() {
    await delay(); const u = requireRoles([...STAFF]);
    const db = read();
    const rows = db.purchase_orders.filter((p) => ["PO raised", "Shipped", "At customs", "Part received"].includes(p.status)).map((p) => {
      const v = poView(db, p);
      const ship = db.proc_shipments.find((s) => s.po_id === p.id);
      return {
        id: p.id, number: p.number, supplier: v.supplier, status: p.status, po_type: p.po_type, expected: p.expected_date, blocked: p.approval?.status === "Pending" ? "Waiting for admin approval" : undefined,
        shipment: ship ? { number: ship.number, stage: ship.stage, eta: ship.eta } : undefined,
        lines: p.lines.map((l) => { const pr = db.products.find((x) => x.id === l.product_id); return { line_id: l.id, name: pr?.name ?? "", sku: pr?.sku ?? "", unit: pr?.unit ?? "Piece", ordered: l.qty, received: l.received_qty, left: l.qty - l.received_qty, tracking: pr?.tracking ?? "none" }; }).filter((l) => l.left > 0),
      };
    }).filter((r) => r.lines.length).sort((a, b) => (a.expected ?? "9").localeCompare(b.expected ?? "9"));
    const grns = db.purchase_orders.flatMap((p) => p.grns.map((g) => ({ number: g.number, po_number: p.number, supplier: db.suppliers.find((s) => s.id === p.supplier_id)?.name ?? "", at: g.at, by: g.by, warehouse: db.warehouses.find((w) => w.id === g.warehouse_id)?.name ?? "", docs: g.docs ?? [] }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15);
    return { rows, grns, warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })), can_receive: u.roles.some((r) => (BUY as readonly string[]).includes(r)) };
  },

  // ---------------------------------------------------------------- suppliers
  async suppliers() {
    await delay(); requireRoles([...STAFF]);
    const db = read();
    const pos = db.purchase_orders.filter((p) => p.status !== "Cancelled").map((p) => poView(db, p));
    return db.suppliers.map((s) => {
      const mine = pos.filter((p) => p.supplier_id === s.id);
      const last = mine.map((p) => p.date).sort().pop();
      const open = mine.filter((p) => ["PO raised", "Shipped", "At customs", "Part received"].includes(p.status));
      return { ...(structuredClone(s) as unknown as Record<string, unknown>), id: s.id, name: s.name, orders: mine.length, bought: round2(mine.reduce((a, p) => a + p.amount, 0)), payable: round2(mine.reduce((a, p) => a + p.payable, 0)), open_orders: open.length, last_order: last };
    }).sort((a, b) => b.bought - a.bought) as Array<{ id: string; name: string; supplier_type?: string; country?: string; phone?: string; email?: string; payment_terms_days?: number; contact_person?: string; address?: string; bank_details?: string; products_note?: string; rating?: number; notes?: string; orders: number; bought: number; payable: number; open_orders: number; last_order?: string }>;
  },
  async saveSupplier(input: { id?: string; name: string; supplier_type: "Local" | "Overseas"; country?: string; phone?: string; email?: string; payment_terms_days?: number; contact_person?: string; address?: string; bank_details?: string; products_note?: string; rating?: number; notes?: string }) {
    await delay(); const u = requireRoles([...BUY]);
    if (!input.name?.trim()) throw new ApiError("invalid", "Supplier name is required.");
    return ctx((db) => {
      const clean = (v?: string) => v?.trim() || undefined;
      const base = {
        name: input.name.trim(), supplier_type: input.supplier_type === "Overseas" ? "Overseas" : "Local", country: clean(input.country) ?? (input.supplier_type === "Overseas" ? "Overseas" : "Bangladesh"),
        phone: clean(input.phone), email: clean(input.email), payment_terms_days: Math.max(0, Math.round(Number(input.payment_terms_days) || 0)), contact_person: clean(input.contact_person), address: clean(input.address),
        bank_details: clean(input.bank_details), products_note: clean(input.products_note), notes: clean(input.notes), rating: input.rating ? Math.min(5, Math.max(1, Math.round(input.rating))) : undefined,
      };
      const defined = Object.fromEntries(Object.entries(base).filter(([, v]) => v !== undefined));
      if (input.id) {
        const s = db.suppliers.find((x) => x.id === input.id) as unknown as Record<string, unknown> | undefined;
        if (!s) throw new ApiError("not_found", "Supplier not found.");
        for (const k of ["phone", "email", "contact_person", "address", "bank_details", "products_note", "notes", "rating"]) delete s[k];
        Object.assign(s, defined);
        audit(db, u, "supplier_update", `Updated supplier ${base.name}`, input.id);
        return { id: input.id };
      }
      const s = { id: uid("sup"), ...defined } as unknown as DB["suppliers"][number];
      db.suppliers.push(s);
      audit(db, u, "supplier_create", `Added supplier ${base.name}`, s.id);
      return { id: s.id };
    });
  },
};
