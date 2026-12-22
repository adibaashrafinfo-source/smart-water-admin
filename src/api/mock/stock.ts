// api.stock.*, api.purchases.*, api.suppliers.* — mock stock ledger, transfers, purchase orders and landed cost.
// stock_movements is the single source of on-hand quantity. Rules come from src/lib/rules/stock.ts.
import { transaction } from "./db";
import { ApiError } from "./model";
import { delay, requireRoles, uid } from "./util";
import { ensureInventory, inv, costVisible, stockByProduct, type InvDB } from "./inventory";
import type { InvMovement, InvTransfer, PurchaseOrder, PoCharges, PoStatus, SupplierPayment, StockSeed } from "./inventory-model";
import type { AppRole } from "../types";
import type { MockUser } from "./model";
import { stockStatus } from "@/lib/rules/pricing";
import { DEFAULT_PO_APPROVAL_LIMIT, poNeedsApproval } from "@/lib/rules/procurement";
import { landedCost, weightedAverageCost, stockCheck, countDifferences, receiptStatus, daysUntil, type LandedMode } from "@/lib/rules/stock";

const READ: AppRole[] = ["admin", "store_manager", "accounts"];
const MOVE: AppRole[] = ["admin", "store_manager"];
const PAY: AppRole[] = ["admin", "accounts"];
const ALLOW_NEGATIVE = false;

type DB = InvDB & StockSeed;
const sdb = () => inv() as DB;
const tx = <T>(fn: (db: DB) => T) => transaction((d) => fn(ensureInventory(d) as DB));
const nowIso = () => new Date().toISOString();
const whName = (db: DB, id: string) => db.warehouses.find((w) => w.id === id)?.name.replace(" warehouse", "") ?? id;
const prod = (db: DB, id: string) => db.products.find((p) => p.id === id);
const costOf = (db: DB, id: string) => db.product_costs.find((c) => c.product_id === id)?.purchase_price ?? 0;
function seq(db: DB, kind: "TR" | "PO" | "GRN") {
  const n = (db.counters[kind] ?? 0) + 1;
  db.counters[kind] = n;
  return `${kind}-${String(n).padStart(4, "0")}`;
}
export function onHand(db: DB, product_id: string, warehouse_id: string) {
  return db.stock_movements.reduce((a, m) => (m.product_id === product_id && m.warehouse_id === warehouse_id ? a + m.qty : a), 0);
}
export function move(db: DB, u: MockUser, m: Omit<InvMovement, "id" | "created_at" | "user_name">) {
  const id = db.stock_movements.reduce((a, x) => Math.max(a, x.id), 0) + 1;
  const row: InvMovement = { ...m, id, user_name: u.full_name, created_by: u.id, created_at: nowIso() };
  db.stock_movements.push(row);
  return row;
}
export function audit(db: DB, u: MockUser, action: string, entity: string, summary: string) {
  db.audit_log.unshift({ id: uid("aud"), actor_id: u.id, actor_name: u.full_name, action, entity, summary, created_at: nowIso() });
}
function takeOut(db: DB, product_id: string, warehouse_id: string, qty: number) {
  const have = onHand(db, product_id, warehouse_id);
  const c = stockCheck(have, -qty, ALLOW_NEGATIVE);
  if (!c.ok) throw new ApiError("insufficient_stock", `Only ${have} in ${whName(db, warehouse_id)}. Stock cannot go below zero.`);
}

export interface StockLevelRow {
  id: string; name: string; sku: string; category: string; unit: string; stock: Record<string, number>; total: number; reorder_level: number; status: string;
  sale_price: number; value_sale: number; cost?: number; value_cost?: number; value_cost_by_wh?: Record<string, number>;
}

export const stock = {
  async levels(input: { warehouse_id?: string; q?: string } = {}): Promise<{ rows: StockLevelRow[]; can_see_cost: boolean; can_move: boolean; warehouses: { id: string; name: string }[] }> {
    await delay();
    const u = requireRoles(READ);
    const db = sdb();
    const show = costVisible(u.roles, db.role_permissions);
    const map = stockByProduct(db.stock_movements);
    const q = input.q?.trim().toLowerCase();
    const rows = db.products.filter((p) => !p.deleted_at && p.is_active !== false && (!q || `${p.name} ${p.sku}`.toLowerCase().includes(q))).map((p) => {
      const st = map.get(p.id) ?? {};
      const total = input.warehouse_id ? st[input.warehouse_id] ?? 0 : Object.values(st).reduce((a, b) => a + b, 0);
      const sale = db.product_prices.find((r) => r.product_id === p.id && r.price_list === "retail")?.price ?? 0;
      const row: StockLevelRow = {
        id: p.id, name: p.name, sku: p.sku, category: db.inv_categories.find((c) => c.id === p.category_id)?.name ?? "—", unit: p.unit ?? "Piece",
        stock: st, total, reorder_level: p.reorder_level ?? 0, status: stockStatus(total, p.reorder_level ?? 0), sale_price: sale, value_sale: sale * total,
      };
      if (show) {
        const c = costOf(db, p.id);
        Object.assign(row, { cost: c, value_cost: c * total, value_cost_by_wh: Object.fromEntries(Object.entries(st).map(([w, q2]) => [w, c * q2])) });
      }
      return row;
    });
    return { rows, can_see_cost: show, can_move: u.roles.some((r) => MOVE.includes(r)), warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name.replace(" warehouse", "") })) };
  },
  async status(input: { warehouse_id?: string } = {}) {
    const { rows } = await stock.levels(input);
    return rows.map((r) => ({ product_id: r.id, total: r.total, reorder_level: r.reorder_level, status: r.status }));
  },
  async ledger(input: { warehouse_id?: string; product_id?: string; limit?: number } = {}) {
    await delay();
    requireRoles(READ);
    const db = sdb();
    return db.stock_movements
      .filter((m) => (!input.warehouse_id || m.warehouse_id === input.warehouse_id) && (!input.product_id || m.product_id === input.product_id))
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "") || b.id - a.id)
      .slice(0, input.limit ?? 100)
      .map((m) => ({ id: m.id, at: m.created_at, product: prod(db, m.product_id)?.name ?? m.product_id, sku: prod(db, m.product_id)?.sku ?? "", type: m.move_type, qty: m.qty, warehouse: whName(db, m.warehouse_id), reference: m.ref_label ?? "—", note: m.note, user: m.user_name ?? "System" }));
  },
  async lotsNearExpiry(input: { days?: number; warehouse_id?: string } = {}) {
    await delay();
    requireRoles(READ);
    const db = sdb();
    const days = input.days ?? 90;
    return db.stock_lots
      .filter((l) => l.qty > 0 && (!input.warehouse_id || l.warehouse_id === input.warehouse_id))
      .map((l) => { const p = prod(db, l.product_id); return { ...l, product: p?.name ?? "", unit: p?.unit ?? "Piece", warehouse: whName(db, l.warehouse_id), days: daysUntil(l.expiry_date) }; })
      .filter((l) => l.days <= days)
      .sort((a, b) => a.days - b.days);
  },
  async transfers(input: { status?: InvTransfer["status"] } = {}) {
    await delay();
    requireRoles(READ);
    const db = sdb();
    return db.stock_transfers.filter((t) => !input.status || t.status === input.status).sort((a, b) => b.sent_at.localeCompare(a.sent_at))
      .map((t) => ({ ...t, product: prod(db, t.product_id)?.name ?? "", sku: prod(db, t.product_id)?.sku ?? "", from: whName(db, t.from_warehouse_id), to: whName(db, t.to_warehouse_id) }));
  },
  async adjust(input: { product_id: string; warehouse_id: string; mode: "set" | "delta"; qty: number; reason: string; note?: string }) {
    await delay();
    const u = requireRoles(MOVE);
    if (!input.reason?.trim()) throw new ApiError("invalid", "Choose a reason for the adjustment.");
    if (!Number.isFinite(input.qty)) throw new ApiError("invalid", "Enter a quantity.");
    return tx((db) => {
      const p = prod(db, input.product_id);
      if (!p) throw new ApiError("not_found", "Product not found.");
      const have = onHand(db, p.id, input.warehouse_id);
      const delta = input.mode === "set" ? input.qty - have : input.qty;
      if (!delta) throw new ApiError("invalid", "The quantity is unchanged.");
      const c = stockCheck(have, delta, ALLOW_NEGATIVE);
      if (!c.ok) throw new ApiError("insufficient_stock", "Stock cannot go below zero.");
      const m = move(db, u, { product_id: p.id, warehouse_id: input.warehouse_id, qty: delta, move_type: input.reason === "Damaged" ? "damaged" : "adjustment", ref_type: "adjustment", ref_label: input.note?.trim() ? `${input.reason}: ${input.note.trim()}` : input.reason, ...(input.note ? { note: input.note } : {}), unit_cost: costOf(db, p.id) });
      audit(db, u, "stock_adjust", "stock_movements", `${p.name} ${delta > 0 ? "+" : ""}${delta} in ${whName(db, input.warehouse_id)} (${input.reason})`);
      return { movement: m, after: c.after };
    });
  },
  async countSheet(input: { warehouse_id: string }) {
    await delay();
    requireRoles(MOVE);
    const db = sdb();
    return db.products.filter((p) => !p.deleted_at && p.is_active !== false).map((p) => ({ product_id: p.id, name: p.name, sku: p.sku, expected: onHand(db, p.id, input.warehouse_id) }));
  },
  async confirmCount(input: { warehouse_id: string; counts: { product_id: string; counted: number | null }[] }) {
    await delay();
    const u = requireRoles(MOVE);
    return tx((db) => {
      const rows = input.counts.map((c) => ({ product_id: c.product_id, expected: onHand(db, c.product_id, input.warehouse_id), counted: c.counted }));
      const diffs = countDifferences(rows);
      for (const d of diffs) {
        if (d.counted < 0) throw new ApiError("invalid", "Counted quantity cannot be negative.");
        move(db, u, { product_id: d.product_id, warehouse_id: input.warehouse_id, qty: d.diff, move_type: "adjustment", ref_type: "count", ref_label: "Count correction", unit_cost: costOf(db, d.product_id) });
      }
      audit(db, u, "stock_count", "stock_movements", `Stock count in ${whName(db, input.warehouse_id)}: ${diffs.length} differences adjusted`);
      return { adjusted: diffs.length, diffs };
    });
  },
  async transferSend(input: { from_warehouse_id: string; to_warehouse_id: string; product_id: string; qty: number; note?: string }) {
    await delay();
    const u = requireRoles(MOVE);
    if (input.from_warehouse_id === input.to_warehouse_id) throw new ApiError("invalid", "Choose two different warehouses.");
    if (!Number.isInteger(input.qty) || input.qty <= 0) throw new ApiError("invalid", "Quantity must be a whole number above 0.");
    return tx((db) => {
      const p = prod(db, input.product_id);
      if (!p) throw new ApiError("not_found", "Product not found.");
      takeOut(db, p.id, input.from_warehouse_id, input.qty);
      const t: InvTransfer = { id: uid("tr"), number: seq(db, "TR"), from_warehouse_id: input.from_warehouse_id, to_warehouse_id: input.to_warehouse_id, product_id: p.id, qty: input.qty, status: "In transit", note: input.note, sent_by_name: u.full_name, sent_at: nowIso() };
      t.id = t.number.toLowerCase();
      db.stock_transfers.push(t);
      move(db, u, { product_id: p.id, warehouse_id: t.from_warehouse_id, qty: -t.qty, move_type: "transfer_out", ref_type: "transfer", ref_id: t.id, ref_label: t.number, unit_cost: costOf(db, p.id) });
      audit(db, u, "transfer_send", "stock_transfers", `${t.number}: ${p.name} ×${t.qty} ${whName(db, t.from_warehouse_id)} to ${whName(db, t.to_warehouse_id)}`);
      return t;
    });
  },
  async transferReceive(input: { id: string }) {
    await delay();
    const u = requireRoles(MOVE);
    return tx((db) => {
      const t = db.stock_transfers.find((x) => x.id === input.id);
      if (!t) throw new ApiError("not_found", "Transfer not found.");
      if (t.status !== "In transit") throw new ApiError("invalid", `${t.number} is already ${t.status.toLowerCase()}.`);
      Object.assign(t, { status: "Received", received_at: nowIso(), closed_by_name: u.full_name });
      move(db, u, { product_id: t.product_id, warehouse_id: t.to_warehouse_id, qty: t.qty, move_type: "transfer_in", ref_type: "transfer", ref_id: t.id, ref_label: t.number, unit_cost: costOf(db, t.product_id) });
      audit(db, u, "transfer_receive", "stock_transfers", `${t.number} received in ${whName(db, t.to_warehouse_id)}`);
      return t;
    });
  },
  async transferCancel(input: { id: string }) {
    await delay();
    const u = requireRoles(MOVE);
    return tx((db) => {
      const t = db.stock_transfers.find((x) => x.id === input.id);
      if (!t) throw new ApiError("not_found", "Transfer not found.");
      if (t.status !== "In transit") throw new ApiError("invalid", `${t.number} is already ${t.status.toLowerCase()}.`);
      Object.assign(t, { status: "Cancelled", received_at: nowIso(), closed_by_name: u.full_name });
      move(db, u, { product_id: t.product_id, warehouse_id: t.from_warehouse_id, qty: t.qty, move_type: "transfer_in", ref_type: "transfer", ref_id: t.id, ref_label: `${t.number} cancelled`, unit_cost: costOf(db, t.product_id) });
      audit(db, u, "transfer_cancel", "stock_transfers", `${t.number} cancelled, stock returned to ${whName(db, t.from_warehouse_id)}`);
      return t;
    });
  },
};

// ---------- Purchases ----------
const PAYABLE: PoStatus[] = ["Shipped", "At customs", "Part received", "Received"];
const OPEN: PoStatus[] = ["PO raised", "Shipped", "At customs", "Part received"];
/** Orders above the approval limit wait for an admin. Throws while the order is not approved. */
export function assertPoApproved(po: PurchaseOrder, what: string) {
  if (po.approval?.status === "Pending") throw new ApiError("approval_needed", `${po.number} is above BDT ${po.approval.limit.toLocaleString("en-IN")} and needs admin approval before you can ${what}.`);
  if (po.approval?.status === "Rejected") throw new ApiError("approval_needed", `${po.number} was rejected by ${po.approval.decided_by ?? "an admin"}. Raise a new order.`);
}
export const goods = (po: PurchaseOrder) => po.lines.reduce((a, l) => a + l.qty * l.supplier_price, 0);

export function poView(db: DB, po: PurchaseOrder) {
  const calc = landedCost(po.lines, po.charges, po.allocation);
  const amount = goods(po);
  return {
    ...structuredClone(po), supplier: db.suppliers.find((s) => s.id === po.supplier_id)?.name ?? "—", amount, outstanding: Math.max(0, amount - po.paid),
    payable: PAYABLE.includes(po.status) || (po.status === "Received" && po.paid < amount) ? Math.max(0, amount - po.paid) : 0,
    landed: { ...calc, lines: calc.lines.map((l, i) => { const p = prod(db, po.lines[i]!.product_id); return { ...l, line_id: po.lines[i]!.id, product_id: po.lines[i]!.product_id, name: p?.name ?? "", sku: p?.sku ?? "", tracking: p?.tracking ?? "none", received_qty: po.lines[i]!.received_qty }; }) },
  };
}
export type PurchaseView = ReturnType<typeof poView>;

export interface PoInput {
  supplier_id: string; po_type: "Import" | "Local"; date: string; expected_date?: string | undefined; due_date?: string | undefined;
  lines: { product_id: string; qty: number; supplier_price: number }[]; charges: PoCharges; allocation: LandedMode;
  currency_note?: string | undefined; notes?: string | undefined; attachments?: { url: string; filename: string }[] | undefined;
}

export const purchases = {
  async meta() {
    await delay(60, 120);
    const u = requireRoles(READ);
    const db = sdb();
    return {
      suppliers: db.suppliers.map((s) => ({ id: s.id, name: s.name, type: s.supplier_type, terms: s.payment_terms_days ?? 0 })),
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })),
      products: db.products.filter((p) => !p.deleted_at && p.is_active !== false).map((p) => ({ id: p.id, name: p.name, sku: p.sku, tracking: p.tracking ?? "none", supplier_price: db.product_costs.find((c) => c.product_id === p.id)?.supplier_price ?? 0 })),
      can_receive: u.roles.some((r) => MOVE.includes(r)), can_pay: u.roles.some((r) => PAY.includes(r)), can_create: true,
    };
  },
  async list(input: { type?: "Import" | "Local"; unpaid?: boolean; q?: string } = {}) {
    await delay();
    requireRoles(READ);
    const db = sdb();
    const q = input.q?.trim().toLowerCase();
    return db.purchase_orders.map((po) => poView(db, po))
      .filter((p) => (!input.type || p.po_type === input.type) && (!input.unpaid || p.outstanding > 0 && p.status !== "Cancelled") && (!q || `${p.number} ${p.supplier} ${p.landed.lines.map((l) => l.name).join(" ")}`.toLowerCase().includes(q)))
      .sort((a, b) => b.number.localeCompare(a.number));
  },
  async get(input: { id: string }) {
    await delay();
    requireRoles(READ);
    const db = sdb();
    const po = db.purchase_orders.find((p) => p.id === input.id);
    if (!po) throw new ApiError("not_found", "Purchase order not found.");
    return poView(db, po);
  },
  async summary() {
    await delay(60, 120);
    requireRoles(READ);
    const db = sdb();
    const views = db.purchase_orders.map((po) => poView(db, po));
    const open = views.filter((p) => OPEN.includes(p.status));
    const since = Date.now() - 30 * 86400000;
    const payables = views.filter((p) => p.payable > 0).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
    const nextDue = payables.map((p) => p.due_date).filter(Boolean).map((d) => daysUntil(d!)).filter((d) => d >= 0).sort((a, b) => a - b)[0];
    return {
      open: open.length, open_import: open.filter((p) => p.po_type === "Import").length, open_local: open.filter((p) => p.po_type === "Local").length,
      in_transit: views.filter((p) => p.status === "Shipped" || p.status === "At customs").length, at_customs: views.filter((p) => p.status === "At customs").length,
      purchases_30: views.filter((p) => p.status !== "Cancelled" && new Date(p.date).getTime() >= since).reduce((a, p) => a + p.amount, 0),
      payable: payables.reduce((a, p) => a + p.payable, 0), next_due_days: nextDue,
      payables: payables.map((p) => ({ id: p.id, supplier_id: p.supplier_id, supplier: p.supplier, number: p.number, due_date: p.due_date, amount: p.payable })),
    };
  },
  async create(input: PoInput) {
    await delay();
    const u = requireRoles(READ);
    if (!input.supplier_id) throw new ApiError("invalid", "Choose a supplier.");
    const lines = input.lines.filter((l) => l.product_id);
    if (!lines.length) throw new ApiError("invalid", "Add at least one product line.");
    if (lines.some((l) => !(l.qty > 0) || !(l.supplier_price > 0))) throw new ApiError("invalid", "Every line needs a quantity and a supplier price above 0.");
    return tx((db) => {
      const number = seq(db, "PO");
      const po: PurchaseOrder = {
        id: number.toLowerCase(), number, supplier_id: input.supplier_id, po_type: input.po_type, date: input.date, expected_date: input.expected_date, due_date: input.due_date,
        status: "PO raised", lines: lines.map((l) => ({ id: uid("pol"), product_id: l.product_id, qty: l.qty, supplier_price: l.supplier_price, received_qty: 0 })),
        charges: { freight: +input.charges.freight || 0, customs: +input.charges.customs || 0, cnf: +input.charges.cnf || 0, other: +input.charges.other || 0 },
        allocation: input.allocation, currency_note: input.currency_note, notes: input.notes, attachments: input.attachments ?? [], paid: 0, milestones: { raised: nowIso() }, grns: [],
      };
      const limit = (db as unknown as { company?: { po_approval_limit?: number } }).company?.po_approval_limit ?? DEFAULT_PO_APPROVAL_LIMIT;
      if (poNeedsApproval(goods(po), limit)) {
        const admin = u.roles.includes("admin");
        po.approval = admin
          ? { status: "Approved", limit, requested_by: u.full_name, requested_at: nowIso(), decided_by: u.full_name, decided_at: nowIso(), note: "Raised by an admin" }
          : { status: "Pending", limit, requested_by: u.full_name, requested_at: nowIso() };
      }
      db.purchase_orders.push(po);
      audit(db, u, "po_create", "purchases", `${number} raised for ${db.suppliers.find((s) => s.id === po.supplier_id)?.name}`);
      return poView(db, po);
    });
  },
  /** Move a PO along the tracker (Shipped, At customs) or cancel it. */
  async update(input: { id: string; status: "Shipped" | "At customs" | "Cancelled" }) {
    await delay();
    const u = requireRoles(READ);
    return tx((db) => {
      const po = db.purchase_orders.find((p) => p.id === input.id);
      if (!po) throw new ApiError("not_found", "Purchase order not found.");
      if (!["PO raised", "Shipped", "At customs"].includes(po.status)) throw new ApiError("invalid", `${po.number} is ${po.status.toLowerCase()} and cannot change.`);
      assertPoApproved(po, "mark it shipped");
      po.status = input.status;
      if (input.status === "Shipped") po.milestones.shipped = nowIso();
      if (input.status === "At customs") po.milestones.customs = nowIso();
      audit(db, u, "po_status", "purchases", `${po.number} marked ${input.status}`);
      return poView(db, po);
    });
  },
  /** Save extra charges and allocation mode; returns the landed cost calculation. */
  async applyLanded(input: { id: string; charges?: PoCharges; allocation?: LandedMode }) {
    await delay();
    const u = requireRoles(READ);
    return tx((db) => {
      const po = db.purchase_orders.find((p) => p.id === input.id);
      if (!po) throw new ApiError("not_found", "Purchase order not found.");
      if (input.charges) po.charges = { freight: +input.charges.freight || 0, customs: +input.charges.customs || 0, cnf: +input.charges.cnf || 0, other: +input.charges.other || 0 };
      if (input.allocation) po.allocation = input.allocation;
      const calc = landedCost(po.lines, po.charges, po.allocation);
      calc.lines.forEach((l, i) => Object.assign(po.lines[i]!, { landed_addon: l.addon, purchase_price: l.purchase_price }));
      audit(db, u, "landed_cost", "purchases", `${po.number} landed cost ${calc.total}`);
      return poView(db, po);
    });
  },
  /** GRN: stock in, landed purchase price (weighted average), PO status. */
  async receiveGoods(input: { id: string; warehouse_id: string; docs?: { name: string; url: string }[] | undefined; lines: { line_id: string; qty: number; serials?: string[] | undefined; batch_no?: string | undefined; expiry_date?: string | undefined }[] }) {
    await delay();
    const u = requireRoles(MOVE);
    return tx((db) => {
      const po = db.purchase_orders.find((p) => p.id === input.id);
      if (!po) throw new ApiError("not_found", "Purchase order not found.");
      if (["Draft", "Cancelled", "Received", "Received, paid"].includes(po.status)) throw new ApiError("invalid", `${po.number} cannot be received (${po.status}).`);
      assertPoApproved(po, "receive goods");
      if (!db.warehouses.some((w) => w.id === input.warehouse_id)) throw new ApiError("invalid", "Choose a warehouse.");
      const todo = input.lines.filter((l) => l.qty > 0);
      if (!todo.length) throw new ApiError("invalid", "Enter the quantity received.");
      const calc = landedCost(po.lines, po.charges, po.allocation);
      const grn = seq(db, "GRN");
      const stock_after: Record<string, number> = {};
      for (const r of todo) {
        const idx = po.lines.findIndex((l) => l.id === r.line_id);
        const line = po.lines[idx];
        if (!line) throw new ApiError("invalid", "Unknown PO line.");
        if (!Number.isInteger(r.qty) || r.qty > line.qty - line.received_qty) throw new ApiError("invalid", `Received quantity is more than ordered (${line.qty - line.received_qty} left).`);
        const p = prod(db, line.product_id)!;
        const serials = (r.serials ?? []).map((s) => s.trim()).filter(Boolean);
        if (serials.length && serials.length !== r.qty) throw new ApiError("invalid", `${p.name}: enter ${r.qty} serial numbers or leave serials empty.`);
        if (p.tracking === "batch_expiry" && r.batch_no && !r.expiry_date) throw new ApiError("invalid", `${p.name}: enter the expiry date for batch ${r.batch_no}.`);
        const landed = calc.lines[idx]!;
        const totalBefore = db.stock_movements.reduce((a, m) => (m.product_id === p.id ? a + m.qty : a), 0);
        let costRow = db.product_costs.find((c) => c.product_id === p.id);
        if (!costRow) { costRow = { product_id: p.id, purchase_price: 0 }; db.product_costs.push(costRow); }
        const avg = weightedAverageCost(totalBefore, costRow.purchase_price ?? 0, r.qty, landed.purchase_price);
        Object.assign(costRow, { supplier_price: line.supplier_price, landed_addon: landed.addon, purchase_price: avg, updated_at: nowIso() });
        Object.assign(line, { received_qty: line.received_qty + r.qty, landed_addon: landed.addon, purchase_price: landed.purchase_price });
        move(db, u, { product_id: p.id, warehouse_id: input.warehouse_id, qty: r.qty, move_type: "purchase", ref_type: "grn", ref_id: po.id, ref_label: grn, unit_cost: landed.purchase_price, ...(serials.length ? { serials } : {}), ...(r.batch_no ? { batch_no: r.batch_no } : {}), ...(r.expiry_date ? { expiry_date: r.expiry_date } : {}) });
        if (r.batch_no && r.expiry_date) db.stock_lots.push({ id: uid("lot"), product_id: p.id, warehouse_id: input.warehouse_id, lot_no: r.batch_no, expiry_date: r.expiry_date, qty: r.qty, created_at: nowIso() });
        stock_after[p.id] = totalBefore + r.qty;
      }
      const st = receiptStatus(po.lines, po.paid >= goods(po));
      if (st) po.status = st as PoStatus;
      po.milestones.received = nowIso();
      po.milestones.received_wh = input.warehouse_id;
      if (st === "Received, paid") po.milestones.paid ??= nowIso();
      po.grns.push({ number: grn, warehouse_id: input.warehouse_id, at: nowIso(), by: u.full_name, ...(input.docs?.length ? { docs: input.docs.slice(0, 10).map((d) => ({ name: String(d.name).slice(0, 160), url: String(d.url) })) } : {}) });
      audit(db, u, "grn", "purchases", `${grn} for ${po.number} into ${whName(db, input.warehouse_id)}`);
      return { grn_number: grn, stock_after, purchase: poView(db, po) };
    });
  },
};

export const suppliers = {
  async list() {
    await delay();
    requireRoles(READ);
    const db = sdb();
    return db.suppliers.map((s) => {
      const pos = db.purchase_orders.filter((p) => p.supplier_id === s.id).map((p) => poView(db, p));
      return { ...s, payable: pos.reduce((a, p) => a + p.payable, 0), open_pos: pos.filter((p) => p.outstanding > 0 && p.status !== "Cancelled").map((p) => ({ id: p.id, number: p.number, outstanding: p.outstanding })) };
    });
  },
  async get(input: { id: string }) {
    const all = await suppliers.list();
    const s = all.find((x) => x.id === input.id);
    if (!s) throw new ApiError("not_found", "Supplier not found.");
    return s;
  },
  async payments(input: { supplier_id?: string } = {}) {
    await delay();
    requireRoles(READ);
    return structuredClone(sdb().supplier_payments.filter((p) => !input.supplier_id || p.supplier_id === input.supplier_id));
  },
  async pay(input: { supplier_id: string; purchase_id?: string | undefined; amount: number; method: string; reference?: string | undefined }): Promise<SupplierPayment> {
    await delay();
    const u = requireRoles(PAY);
    if (!(input.amount > 0)) throw new ApiError("invalid", "Amount must be more than 0.");
    if (!input.method) throw new ApiError("invalid", "Choose a payment method.");
    return tx((db) => {
      const supplier = db.suppliers.find((s) => s.id === input.supplier_id);
      if (!supplier) throw new ApiError("not_found", "Supplier not found.");
      const open = db.purchase_orders.filter((p) => p.supplier_id === supplier.id && p.status !== "Cancelled" && p.approval?.status !== "Pending" && p.approval?.status !== "Rejected" && goods(p) > p.paid && (!input.purchase_id || p.id === input.purchase_id)).sort((a, b) => a.date.localeCompare(b.date));
      const due = open.reduce((a, p) => a + goods(p) - p.paid, 0);
      if (input.amount > due) throw new ApiError("invalid", `Amount is more than the BDT ${due} owed.`);
      let left = input.amount;
      for (const po of open) {
        const take = Math.min(left, goods(po) - po.paid);
        po.paid += take;
        left -= take;
        if (po.paid >= goods(po)) { po.milestones.paid = nowIso(); if (po.status === "Received") po.status = "Received, paid"; }
        if (!left) break;
      }
      const pay: SupplierPayment = { id: uid("sp"), supplier_id: supplier.id, purchase_id: input.purchase_id, amount: input.amount, method: input.method, reference: input.reference, paid_at: nowIso(), paid_by_name: u.full_name };
      db.supplier_payments.push(pay);
      audit(db, u, "supplier_pay", "supplier_payments", `Paid ${supplier.name} BDT ${input.amount} (${input.method})`);
      return pay;
    });
  },
};
