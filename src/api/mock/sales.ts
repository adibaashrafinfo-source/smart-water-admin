// api.pos.*, api.sales.*, api.customers (POS quick list) and api.forecast.* — mock sales, invoices, payments and reorder forecast.
// Every write goes through one transaction; stock leaves through stock_movements only.
import { transaction } from "./db";
import { ApiError } from "./model";
import { delay, requireRoles, requireUser, uid } from "./util";
import { ensureInventory, inv, costVisible, type InvDB } from "./inventory";
import { onHand, move, audit } from "./stock";
import type { StockSeed } from "./inventory-model";
import type { AppRole } from "../types";
import type { MockUser } from "./model";
import { hasRole } from "@/lib/rules/roles";
import { stockCheck } from "@/lib/rules/stock";
import { posTotals, priceFloor, payStatus, paymentError, phoneKey, dueDateOrDefault, vatRateError, type PayStatus } from "@/lib/rules/pos";
import { nextDocNumber } from "@/lib/rules/numbering";
import { round2 } from "@/lib/rules/money";
import { forecastReorder } from "@/lib/rules/forecast";
import { buildSalesHistory, EXTRA_CUSTOMERS, CUSTOMER_PATCH } from "./seed/sales-history";

export const PAY_METHODS = ["Cash", "bKash", "Nagad", "Card", "Bank"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export interface PosCustomer { id: string; name: string; phone?: string | undefined; email?: string | undefined; address?: string | undefined; city?: string | undefined; customer_type?: "Corporate" | "Dealer" | "Cash" | "Individual" | undefined; credit_limit: number; is_walk_in?: boolean | undefined; owner_id?: string | undefined; is_demo?: boolean | undefined; created_at: string }
export interface InvoiceLine { product_id: string; name: string; sku: string; unit: string; qty: number; price: number; cost?: number | undefined; returned_qty?: number | undefined }
export interface SalePayment { id: string; invoice_id: string; method: PayMethod; amount: number; reference?: string | undefined; at: string; by_name: string }
export interface SalesInvoice {
  id: string; number: string; customer_id: string; warehouse_id: string; price_list: string; lines: InvoiceLine[];
  subtotal: number; discount: number; vat_rate: number; vat: number; total: number; cost_total: number; paid: number;
  cashier_id: string; cashier_name: string; created_at: string; due_date?: string | undefined; due_notice?: string | undefined; channel?: "POS" | "Order" | "Project" | undefined; order_id?: string | undefined; share_token?: string | undefined; share_expires?: string | undefined; is_demo?: boolean | undefined;
}
export interface HeldBill { id: string; label: string; customer_id: string; price_list: string; warehouse_id: string; lines: { product_id: string; qty: number; price: number }[]; discount: number; by_id: string; by_name: string; at: string }
export type ReturnOutcome = "Credit note" | "Refund" | "Replacement";
export interface DocRef { id: string; number: string; invoice_id: string; kind: "challan" | "credit_note"; outcome?: ReturnOutcome | undefined; amount?: number | undefined; lines: { product_id: string; qty: number }[]; at: string; by_name: string }
export interface Company {
  legal_name: string; tagline: string; address: string; phone: string; email: string; website: string; bin: string; vat_rate: number; notes: string; terms: string;
  logo_url?: string | undefined; cost_method?: "Weighted average" | undefined; discount_limit_pct?: number | undefined; show_words?: boolean | undefined;
  invoice_prefix?: string | undefined; pay_methods?: string[] | undefined; units?: string[] | undefined; po_approval_limit?: number | undefined;
}
export interface Quotation { id: string; number: string; customer_id: string; status: "Accepted" | "Converted"; owner_id: string; lines: InvoiceLine[]; service: number; accepted_at: string; order_id?: string | undefined; is_demo?: boolean | undefined }
export interface SalesOrder { id: string; number: string; quotation_id?: string | undefined; customer_id: string; warehouse_id: string; lines: InvoiceLine[]; status: "Open" | "Invoiced"; invoice_id?: string | undefined; created_at: string; by_name: string }
export interface ProjectMaterial { product_id: string; name: string; sku: string; unit: string; planned: number; issued: number }
export interface ProjectMilestone { id: string; label: string; pct: number; amount: number; status: "Received" | "Pending" | "Later"; received_at?: string | undefined; paid?: number | undefined }
export interface ProjectPayment { id: string; amount: number; method: string; reference?: string | undefined; at: string; by_name: string; note?: string | undefined; milestone_ids: string[] }
export interface ProjectCost { id: string; label: string; amount: number; date: string; by_name: string }
export interface ProjectCommission { id: string; employee_id: string; percent: number; paid_month?: string | undefined; paid_amount?: number | undefined }
export interface ProjectJob { payments?: ProjectPayment[] | undefined; costs?: ProjectCost[] | undefined; commissions?: ProjectCommission[] | undefined; completed_at?: string | undefined; id: string; number: string; name: string; customer_id: string; engineer_id: string; owner_id: string; stage: string; materials: ProjectMaterial[]; title?: string | undefined; quotation_id?: string | undefined; stage_dates?: Record<string, string> | undefined; milestones?: ProjectMilestone[] | undefined; docs?: { id: string; name: string; url?: string | undefined; at: string }[] | undefined; delivery_on?: string | undefined; value?: number | undefined; completed?: boolean | undefined; delay_note?: string | undefined; branch_id?: string | undefined; created_at?: string | undefined; issues: { id: string; warehouse_id: string; lines: { product_id: string; qty: number }[]; at: string; by_name: string }[]; is_demo?: boolean | undefined }

interface SalesStore { customers: PosCustomer[]; sales_invoices: SalesInvoice[]; sale_payments: SalePayment[]; held_bills: HeldBill[]; sale_docs: DocRef[]; company: Company; sales_orders?: SalesOrder[]; quotations?: Quotation[]; projects?: ProjectJob[]; sales_history_v?: number }
export const SERVICE_SKU = "SERVICE";
export type DB = InvDB & StockSeed & SalesStore;

const POS: AppRole[] = ["admin", "cashier"];
const VIEW: AppRole[] = ["admin", "cashier", "accounts", "store_manager", "sales_manager"];
const RECEIVE: AppRole[] = ["admin", "cashier", "accounts"];
const FORECAST: AppRole[] = ["admin", "store_manager"];
const DAY = 86400000;
const nowIso = () => new Date().toISOString();

function seedHistory(db: DB) {
  if (db.sales_history_v === 1) return;
  const t = nowIso();
  for (const [id, patch] of Object.entries(CUSTOMER_PATCH)) { const c = db.customers.find((x) => x.id === id); if (c) Object.assign(c, patch); }
  for (const c of EXTRA_CUSTOMERS) if (!db.customers.some((x) => x.id === c.id)) db.customers.push({ ...c, created_at: t });
  const h = buildSalesHistory(db as unknown as Parameters<typeof buildSalesHistory>[0]);
  const have = new Set(db.sales_invoices.map((i) => i.number));
  db.sales_invoices.push(...h.invoices.filter((i) => !have.has(i.number)));
  db.sale_payments.push(...h.payments.filter((p) => !have.has(p.invoice_id.toUpperCase())));
  db.sale_docs.push(...h.docs);
  db.quotations = h.quotations; db.projects = h.projects; db.sales_orders = [];
  db.company = { ...db.company, cost_method: "Weighted average", discount_limit_pct: 5, show_words: true, invoice_prefix: `INV-${new Date().getFullYear()}-`, pay_methods: ["Cash", "bKash", "Nagad", "Bank"], units: ["Piece", "Bag", "kg", "Litre", "Set"], notes: db.company.notes };
  db.sales_history_v = 1;
}
function seedSales(db: DB) {
  if (Array.isArray(db.sales_invoices)) { seedHistory(db); return; }
  const t = nowIso();
  const at = new Date(Date.now() - 8 * DAY); at.setHours(11, 42, 0, 0);
  const pid = (sku: string) => db.products.find((p) => p.sku === sku)!;
  const cost = (id: string) => db.product_costs.find((c) => c.product_id === id)?.purchase_price ?? 0;
  const ln = (sku: string, qty: number, price: number, name?: string): InvoiceLine => { const p = pid(sku); return { product_id: p.id, name: name ?? p.name, sku, unit: p.unit ?? "Piece", qty, price, cost: cost(p.id) }; };
  const lines = [ln("CART-5M-20", 20, 260), ln("RESIN-CAT-25", 4, 8200, "Cation resin 25 L bag"), ln("UV-LAMP-40W", 2, 3900), ln("ANTISC-20", 1, 10200)];
  const tt = posTotals(lines, 2000, 15);
  Object.assign(db, {
    customers: [
      { id: "cus-walkin", name: "Walk-in customer", credit_limit: 0, is_walk_in: true, created_at: t },
      { id: "cus-greenfield", name: "Greenfield Pharma Ltd.", phone: "[Customer phone]", address: "Gazipur, Dhaka", credit_limit: 500000, created_at: t },
      { id: "cus-apex", name: "Apex Textile Ltd.", phone: "[Customer phone]", address: "Narayanganj", credit_limit: 300000, created_at: t },
      { id: "cus-sunrise", name: "Sunrise Hospital", phone: "[Customer phone]", address: "Chattogram", credit_limit: 200000, created_at: t },
      { id: "cus-delta", name: "Delta Food Processing", phone: "[Customer phone]", address: "Savar, Dhaka", credit_limit: 150000, created_at: t },
    ],
    sales_invoices: [{ id: "inv-2026-0412", number: "INV-2026-0412", customer_id: "cus-greenfield", warehouse_id: "wh-dhk", price_list: "retail", lines, subtotal: tt.subtotal, discount: tt.discount, vat_rate: 15, vat: tt.vat, total: tt.total, cost_total: round2(tt.taxable - tt.profit), paid: 62100, cashier_id: "u-cash", cashier_name: "Sumon Mia", created_at: at.toISOString(), is_demo: true }],
    sale_payments: [
      { id: "pay-1", invoice_id: "inv-2026-0412", method: "Cash", amount: 42100, at: at.toISOString(), by_name: "Sumon Mia" },
      { id: "pay-2", invoice_id: "inv-2026-0412", method: "bKash", amount: 20000, reference: "[transaction ID]", at: at.toISOString(), by_name: "Sumon Mia" },
    ],
    held_bills: [
      { id: "hold-1", label: "Apex Textile · 2 items", customer_id: "cus-apex", price_list: "dealer", warehouse_id: "wh-dhk", lines: [{ product_id: pid("SAND-25").id, qty: 10, price: 900 }, { product_id: pid("PRESS-GAUGE").id, qty: 2, price: 710 }], discount: 0, by_id: "u-cash", by_name: "Sumon Mia", at: t },
      { id: "hold-2", label: "Walk-in · 1 item", customer_id: "cus-walkin", price_list: "retail", warehouse_id: "wh-dhk", lines: [{ product_id: pid("CART-1M-20").id, qty: 5, price: 320 }], discount: 0, by_id: "u-cash", by_name: "Sumon Mia", at: t },
    ],
    sale_docs: [],
    company: {
      legal_name: "Smart Water & Technologies", tagline: "Water Treatment Solutions · Dhaka · Chattogram", address: "Dhaka, Bangladesh", phone: "[Company phone]", email: "[Company email]", website: "[Website]", bin: "[BIN number]", vat_rate: 15,
      notes: "Thank you for your business. Replacement reminders for membranes, resin and cartridges will be sent before they are due.",
      terms: "Warranty follows the manufacturer's terms. Goods can be returned within 7 days if unused and sealed.",
    },
  } satisfies SalesStore);
  const y = new Date().getFullYear();
  db.counters = { ...db.counters, [`INV-${y}`]: Math.max(db.counters[`INV-${y}`] ?? 0, 412) };
  seedHistory(db);
}
export function sdb(): DB {
  const db = inv() as DB;
  if (!Array.isArray(db.sales_invoices) || db.sales_history_v !== 1) return tx((d) => d);
  return db;
}
export const tx = <T>(fn: (db: DB) => T) => transaction((d) => { const db = ensureInventory(d) as DB; seedSales(db); return fn(db); });

export const prod = (db: DB, id: string) => db.products.find((p) => p.id === id);
export const priceOf = (db: DB, id: string, list: string) => db.product_prices.find((r) => r.product_id === id && r.price_list === list)?.price ?? db.product_prices.find((r) => r.product_id === id && r.price_list === "retail")?.price ?? 0;
export const costOf = (db: DB, id: string) => db.product_costs.find((c) => c.product_id === id)?.purchase_price ?? 0;
export const whName = (db: DB, id: string) => db.warehouses.find((w) => w.id === id)?.name ?? id;
export const customerDue = (db: DB, id: string) => round2(db.sales_invoices.filter((i) => i.customer_id === id).reduce((a, i) => a + Math.max(0, i.total - i.paid - creditOf(db, i.id)), 0));
export const creditOf = (db: DB, invoiceId: string) => round2(db.sale_docs.filter((d) => d.invoice_id === invoiceId && d.kind === "credit_note").reduce((a, d) => a + (d.amount ?? 0), 0));
export const isAdmin = (u: MockUser) => hasRole(u.roles, "admin");
/** Who may change the VAT percent on a sale: admin and the managers. Cashiers use the shop default. */
export const canSetVat = (u: MockUser) => u.roles.some((r) => r === "admin" || r === "sales_manager" || r === "store_manager");
export const findByPhone = (db: DB, phone?: string, exceptId?: string) => { const k = phoneKey(phone); return k ? db.customers.find((c) => !c.is_walk_in && c.id !== exceptId && phoneKey(c.phone) === k) : undefined; };
export function seqNo(db: DB, kind: "INV" | "DC" | "CN") {
  const r = nextDocNumber(kind, db.counters);
  db.counters = r.counters;
  return r.number;
}
export function warehouseFor(u: MockUser, wanted?: string) {
  if (isAdmin(u)) return wanted || u.warehouse_id || "wh-dhk";
  if (!u.warehouse_id) throw new ApiError("forbidden", "Your account is not linked to a warehouse.");
  if (wanted && wanted !== u.warehouse_id) throw new ApiError("forbidden", "You can only sell from your own warehouse.");
  return u.warehouse_id;
}

export function invoiceView(db: DB, i: SalesInvoice, showCost: boolean) {
  const c = db.customers.find((x) => x.id === i.customer_id);
  const credit = creditOf(db, i.id);
  const balance = round2(Math.max(0, i.total - i.paid - credit));
  const payments = db.sale_payments.filter((p) => p.invoice_id === i.id).map((p) => ({ ...p }));
  const view = {
    id: i.id, number: i.number, created_at: i.created_at, warehouse: whName(db, i.warehouse_id), price_list: i.price_list,
    customer: { id: c?.id ?? "", name: c?.name ?? "Walk-in customer", phone: c?.phone, address: c?.address, is_walk_in: !!c?.is_walk_in },
    lines: i.lines.map((l) => ({ product_id: l.product_id, name: l.name, sku: l.sku, unit: l.unit, qty: l.qty, price: l.price, amount: round2(l.qty * l.price), returned_qty: l.returned_qty ?? 0 })),
    subtotal: i.subtotal, discount: i.discount, taxable: round2(i.subtotal - i.discount), vat_rate: i.vat_rate, vat: i.vat, total: i.total, paid: i.paid, credit, balance,
    status: (credit && balance <= 0 && i.paid < i.total ? "PAID" : payStatus(i.total, i.paid + credit)) as PayStatus,
    methods: [...new Set(payments.map((p) => p.method))], payments, cashier_name: i.cashier_name,
    docs: db.sale_docs.filter((d) => d.invoice_id === i.id).map((d) => ({ id: d.id, number: d.number, kind: d.kind, amount: d.amount, at: d.at })),
    share_token: i.share_token, share_expires: i.share_expires, company: { ...db.company },
  };
  return showCost ? { ...view, profit: round2(view.taxable - i.cost_total) } : view;
}
export type InvoiceView = ReturnType<typeof invoiceView> & { profit?: number };

export interface CheckoutInput {
  customer_id: string; warehouse_id?: string | undefined; price_list: string; discount: number;
  lines: { product_id: string; qty: number; price?: number | undefined }[];
  payments: { method: PayMethod; amount: number; reference?: string | undefined }[];
  held_id?: string | undefined;
  /** Admin / manager only: VAT percent for this sale. */
  vat_rate?: number | undefined;
  /** Next payment date when the bill is not paid in full. */
  due_date?: string | undefined;
}

export const pos = {
  async meta(input: { warehouse_id?: string } = {}) {
    await delay(80, 160);
    const u = requireRoles(POS);
    const db = sdb();
    const wh = warehouseFor(u, input.warehouse_id);
    const admin = isAdmin(u);
    const y = new Date().getFullYear();
    return {
      warehouse_id: wh, can_pick_warehouse: admin, can_override_price: admin, show_profit: admin, can_set_vat: canSetVat(u),
      next_number: `INV-${y}-${String((db.counters[`INV-${y}`] ?? 0) + 1).padStart(4, "0")}`,
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })),
      price_lists: db.price_lists.map((p) => ({ code: p.code, name: p.name })),
      categories: db.inv_categories.map((c) => ({ id: c.id, name: c.name })),
      customers: db.customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone, is_walk_in: !!c.is_walk_in, credit_limit: c.credit_limit, due: customerDue(db, c.id) })),
      vat_rate: db.company.vat_rate, pay_methods: db.company.pay_methods ?? [...PAY_METHODS], discount_limit_pct: admin ? undefined : db.company.discount_limit_pct,
      products: db.products.filter((p) => !p.deleted_at && p.is_active !== false).map((p) => {
        const prices: Record<string, number> = {};
        for (const pl of db.price_lists) prices[pl.code] = priceOf(db, p.id, pl.code);
        const row = { id: p.id, name: p.name, sku: p.sku, barcode: p.barcode, unit: p.unit ?? "Piece", category_id: p.category_id ?? "", prices, min_price: p.min_price, stock: onHand(db, p.id, wh), reorder_level: p.reorder_level ?? 0 };
        return admin ? { ...row, cost: costOf(db, p.id) } : row;
      }),
    };
  },
  async quickCustomer(input: { name: string; phone?: string; address?: string }) {
    await delay();
    const u = requireRoles(POS);
    if (!input.name?.trim()) throw new ApiError("invalid", "Customer name is required.");
    return tx((db) => {
      // One mobile number = one customer. If it is already saved, use that customer and tell the user.
      const ex = findByPhone(db, input.phone);
      if (ex) {
        db.notifications.unshift({ id: uid("n"), is_read: false, created_at: nowIso(), user_id: u.id, title: "Customer already exists", body: `${ex.name} already has the mobile number ${ex.phone}. Using that customer.`, link: "/admin/inventory/pos" });
        return { id: ex.id, name: ex.name, phone: ex.phone, is_walk_in: false, credit_limit: ex.credit_limit, due: customerDue(db, ex.id), duplicate: true as const };
      }
      const c: PosCustomer = { id: uid("cus"), name: input.name.trim(), phone: input.phone?.trim() || undefined, address: input.address?.trim() || undefined, credit_limit: 0, created_at: nowIso() };
      db.customers.push(c);
      audit(db, u, "customer_create", "customers", `Customer ${c.name} added at POS`);
      return { id: c.id, name: c.name, phone: c.phone, is_walk_in: false, credit_limit: 0, due: 0, duplicate: false as const };
    });
  },
  async checkout(input: CheckoutInput) {
    await delay();
    const u = requireRoles(POS);
    if (!input.lines.length) throw new ApiError("invalid", "Add at least one product to the bill.");
    return tx((db) => {
      const wh = warehouseFor(u, input.warehouse_id);
      const cust = db.customers.find((c) => c.id === input.customer_id);
      if (!cust) throw new ApiError("invalid", "Choose a customer.");
      const lines: InvoiceLine[] = input.lines.map((l) => {
        const p = prod(db, l.product_id);
        if (!p) throw new ApiError("not_found", "A product on the bill no longer exists.");
        if (!Number.isInteger(l.qty) || l.qty <= 0) throw new ApiError("invalid", `Quantity for ${p.name} must be a whole number above 0.`);
        const listPrice = priceOf(db, p.id, input.price_list);
        const price = l.price ?? listPrice;
        if (price !== listPrice && !isAdmin(u)) throw new ApiError("forbidden", "You cannot change prices on the bill.");
        if (!priceFloor(price, p.min_price, isAdmin(u)).ok) throw new ApiError("price_floor", `${p.name}: price is below the minimum of ${p.min_price}.`);
        const c = stockCheck(onHand(db, p.id, wh), -l.qty, false);
        if (!c.ok) throw new ApiError("insufficient_stock", `${p.name}: only ${onHand(db, p.id, wh)} in stock at ${whName(db, wh)}.`);
        return { product_id: p.id, name: p.name, sku: p.sku, unit: p.unit ?? "Piece", qty: l.qty, price, cost: costOf(db, p.id) };
      });
      let vatRate = db.company.vat_rate;
      if (input.vat_rate !== undefined && input.vat_rate !== vatRate) {
        if (!canSetVat(u)) throw new ApiError("forbidden", "Only an admin or manager can change the VAT on a sale.");
        const ve = vatRateError(input.vat_rate); if (ve) throw new ApiError("invalid", ve);
        vatRate = Number(input.vat_rate);
      }
      const t = posTotals(lines, input.discount, vatRate);
      if (input.discount > t.subtotal) throw new ApiError("invalid", "Discount cannot be more than the subtotal.");
      const lim = db.company.discount_limit_pct;
      if (!isAdmin(u) && lim !== undefined && input.discount > (t.subtotal * lim) / 100 + 0.005) throw new ApiError("discount_limit", `Discount is above your limit of ${lim}% (${round2((t.subtotal * lim) / 100)}).`);
      const allowed = db.company.pay_methods ?? [...PAY_METHODS];
      const off = input.payments.find((p) => p.amount > 0 && !allowed.includes(p.method));
      if (off) throw new ApiError("invalid", `${off.method} payments are turned off in settings.`);
      const pays = input.payments.filter((p) => p.amount > 0);
      const paid = round2(pays.reduce((a, p) => a + p.amount, 0));
      const perr = paymentError({ total: t.total, paid, walkIn: !!cust.is_walk_in, creditLimit: cust.credit_limit, currentDue: customerDue(db, cust.id) });
      if (perr) throw new ApiError("payment", perr);
      const number = seqNo(db, "INV");
      const at = nowIso();
      const inv: SalesInvoice = { id: number.toLowerCase(), number, customer_id: cust.id, warehouse_id: wh, price_list: input.price_list, lines, subtotal: t.subtotal, discount: t.discount, vat_rate: vatRate, vat: t.vat, total: t.total, cost_total: round2(t.taxable - t.profit), paid, cashier_id: u.id, cashier_name: u.full_name, created_at: at, ...(paid < t.total - 0.005 ? { due_date: dueDateOrDefault(input.due_date) } : {}) };
      db.sales_invoices.push(inv);
      for (const p of pays) db.sale_payments.push({ id: uid("pay"), invoice_id: inv.id, method: p.method, amount: round2(p.amount), reference: p.reference, at, by_name: u.full_name });
      for (const l of lines) move(db, u, { product_id: l.product_id, warehouse_id: wh, qty: -l.qty, move_type: "sale", ref_type: "invoice", ref_id: inv.id, ref_label: number, unit_cost: l.cost });
      if (input.held_id) db.held_bills = db.held_bills.filter((h) => h.id !== input.held_id);
      audit(db, u, "sale_complete", "sales_invoices", `${number}: ${cust.name}, total ${t.total}`);
      return { id: inv.id, number };
    });
  },
  async hold(input: Omit<HeldBill, "id" | "label" | "by_id" | "by_name" | "at" | "warehouse_id"> & { warehouse_id?: string | undefined; id?: string | undefined }) {
    await delay(80, 160);
    const u = requireRoles(POS);
    if (!input.lines.length) throw new ApiError("invalid", "The bill is empty.");
    return tx((db) => {
      const c = db.customers.find((x) => x.id === input.customer_id);
      const h: HeldBill = { id: input.id ?? uid("hold"), label: `${c?.is_walk_in ? "Walk-in" : c?.name ?? "Customer"} · ${input.lines.length} item${input.lines.length > 1 ? "s" : ""}`, customer_id: input.customer_id, price_list: input.price_list, warehouse_id: warehouseFor(u, input.warehouse_id), lines: input.lines, discount: input.discount, by_id: u.id, by_name: u.full_name, at: nowIso() };
      db.held_bills = [...db.held_bills.filter((x) => x.id !== h.id), h];
      return h;
    });
  },
  async heldList() {
    await delay(60, 120);
    const u = requireRoles(POS);
    const db = sdb();
    return db.held_bills.filter((h) => isAdmin(u) || h.warehouse_id === u.warehouse_id).map((h) => ({ ...h, total: posTotals(h.lines, h.discount, db.company.vat_rate).total })).sort((a, b) => b.at.localeCompare(a.at));
  },
  async resume(input: { id: string }) {
    await delay(60, 120);
    requireRoles(POS);
    const h = sdb().held_bills.find((x) => x.id === input.id);
    if (!h) throw new ApiError("not_found", "This held bill is gone.");
    return structuredClone(h);
  },
  async discard(input: { id: string }) {
    await delay(60, 120);
    requireRoles(POS);
    return tx((db) => { db.held_bills = db.held_bills.filter((h) => h.id !== input.id); return { ok: true }; });
  },
  async todayBills() {
    await delay(60, 140);
    const u = requireRoles(POS);
    const db = sdb();
    const start = new Date(); start.setHours(0, 0, 0, 0);
    return db.sales_invoices.filter((i) => new Date(i.created_at) >= start && (isAdmin(u) || i.cashier_id === u.id)).sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((i) => ({ id: i.id, number: i.number, customer: db.customers.find((c) => c.id === i.customer_id)?.name ?? "", total: i.total, status: payStatus(i.total, i.paid + creditOf(db, i.id)), at: i.created_at }));
  },
};

export function getInv(db: DB, id: string) {
  const i = db.sales_invoices.find((x) => x.id === id || x.number === id);
  if (!i) throw new ApiError("not_found", "Invoice not found.");
  return i;
}

export const sales = {
  async get(input: { id: string }): Promise<InvoiceView> {
    await delay(80, 160);
    const u = requireRoles(VIEW);
    const db = sdb();
    return invoiceView(db, getInv(db, input.id), isAdmin(u) && costVisible(u.roles, db.role_permissions));
  },
  async receivePayment(input: { invoice_id: string; method: PayMethod; amount: number; reference?: string }) {
    await delay();
    const u = requireRoles(RECEIVE);
    if (!(input.amount > 0)) throw new ApiError("invalid", "Enter an amount above 0.");
    return tx((db) => {
      const i = getInv(db, input.invoice_id);
      const bal = round2(i.total - i.paid - creditOf(db, i.id));
      if (input.amount > bal + 0.005) throw new ApiError("invalid", `Only ${bal} is due on ${i.number}.`);
      i.paid = round2(i.paid + input.amount);
      db.sale_payments.push({ id: uid("pay"), invoice_id: i.id, method: input.method, amount: round2(input.amount), reference: input.reference?.trim() || undefined, at: nowIso(), by_name: u.full_name });
      audit(db, u, "payment_receive", "sales_invoices", `${i.number}: ${input.method} ${input.amount}`);
      return { ok: true };
    });
  },
  async createChallan(input: { invoice_id: string }) {
    await delay();
    const u = requireRoles(VIEW);
    return tx((db) => {
      const i = getInv(db, input.invoice_id);
      const d: DocRef = { id: uid("dc"), number: seqNo(db, "DC"), invoice_id: i.id, kind: "challan", lines: i.lines.map((l) => ({ product_id: l.product_id, qty: l.qty })), at: nowIso(), by_name: u.full_name };
      db.sale_docs.push(d);
      audit(db, u, "challan_create", "sale_docs", `${d.number} for ${i.number}`);
      return d;
    });
  },
  /** Goods come back: stock returns to the invoice's warehouse and a credit note reduces what is owed. */
  async createReturn(input: { invoice_id: string; lines: { product_id: string; qty: number }[]; outcome?: ReturnOutcome | undefined; refund_method?: PayMethod | undefined }) {
    const outcome: ReturnOutcome = input.outcome ?? "Credit note";
    await delay();
    const u = requireRoles(["admin", "accounts", "store_manager"]);
    const lines = input.lines.filter((l) => l.qty > 0);
    if (!lines.length) throw new ApiError("invalid", "Choose at least one item to return.");
    return tx((db) => {
      const i = getInv(db, input.invoice_id);
      let goods = 0;
      for (const r of lines) {
        const l = i.lines.find((x) => x.product_id === r.product_id && x.sku !== SERVICE_SKU);
        if (!l) throw new ApiError("invalid", "That item is not on this invoice.");
        if (!Number.isInteger(r.qty) || r.qty > l.qty - (l.returned_qty ?? 0)) throw new ApiError("invalid", `${l.name}: you can return at most ${l.qty - (l.returned_qty ?? 0)}.`);
        move(db, u, { product_id: l.product_id, warehouse_id: i.warehouse_id, qty: r.qty, move_type: "sale_return", ref_type: "credit_note", ref_id: i.id, ref_label: `Return on ${i.number}`, unit_cost: l.cost });
        if (outcome === "Replacement") {
          // Same goods go back out: stock is checked again, no money changes hands.
          const c = stockCheck(onHand(db, l.product_id, i.warehouse_id), -r.qty, false);
          if (!c.ok) throw new ApiError("insufficient_stock", `${l.name}: not enough stock for a replacement.`);
          move(db, u, { product_id: l.product_id, warehouse_id: i.warehouse_id, qty: -r.qty, move_type: "sale", ref_type: "invoice", ref_id: i.id, ref_label: `Replacement on ${i.number}`, unit_cost: l.cost });
          continue;
        }
        l.returned_qty = (l.returned_qty ?? 0) + r.qty;
        goods += r.qty * l.price;
      }
      const share = i.subtotal ? goods / i.subtotal : 0;
      const amount = outcome === "Replacement" ? 0 : round2((goods - i.discount * share) * (1 + i.vat_rate / 100));
      if (outcome === "Refund") {
        if (amount > i.paid + 0.005) throw new ApiError("invalid", `Only ${i.paid} was paid on ${i.number}; refund the rest as a credit note.`);
        i.paid = round2(i.paid - amount);
        db.sale_payments.push({ id: uid("pay"), invoice_id: i.id, method: input.refund_method ?? "Cash", amount: -amount, reference: "Refund", at: nowIso(), by_name: u.full_name });
      }
      const d: DocRef = { id: uid("cn"), number: seqNo(db, "CN"), invoice_id: i.id, kind: "credit_note", outcome, amount, lines, at: nowIso(), by_name: u.full_name };
      db.sale_docs.push(d);
      audit(db, u, "sale_return", "sale_docs", `${d.number} for ${i.number}: ${outcome}${amount ? ` ${amount}` : ""}`);
      return d;
    });
  },
  async shareLink(input: { invoice_id: string }) {
    await delay(60, 120);
    requireRoles(VIEW);
    return tx((db) => {
      const i = getInv(db, input.invoice_id);
      if (!i.share_token || !i.share_expires || new Date(i.share_expires) < new Date()) {
        i.share_token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
        i.share_expires = new Date(Date.now() + 30 * DAY).toISOString();
      }
      return { token: i.share_token, expires: i.share_expires };
    });
  },
  /** Public, no sign-in: only via a valid unexpired token. Never includes cost or profit. */
  async publicView(input: { token: string }) {
    await delay(80, 160);
    const db = inv() as DB;
    const i = Array.isArray(db.sales_invoices) ? db.sales_invoices.find((x) => x.share_token && x.share_token === input.token) : undefined;
    if (!i || !i.share_expires || new Date(i.share_expires) < new Date()) throw new ApiError("not_found", "This invoice link is invalid or has expired.");
    const v = invoiceView(db, i, false);
    return { ...v, payments: v.payments.map((p) => ({ id: p.id, method: p.method, amount: p.amount, at: p.at })), share_token: undefined };
  },
};

// ---------- Reorder forecast ----------
export const forecast = {
  async options() {
    await delay(60, 120);
    requireRoles(FORECAST);
    const db = sdb();
    return { products: db.products.filter((p) => !p.deleted_at && p.is_active !== false).map((p) => ({ id: p.id, name: p.name, sku: p.sku })), warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })) };
  },
  async reorder(input: { product_id: string; warehouse_id: string; window_days?: number }) {
    await delay();
    requireRoles(FORECAST);
    const db = sdb();
    const p = prod(db, input.product_id);
    if (!p) throw new ApiError("not_found", "Product not found.");
    const windowDays = input.window_days ?? 60;
    const since = Date.now() - windowDays * DAY;
    const moves = db.stock_movements.filter((m) => m.product_id === p.id && m.warehouse_id === input.warehouse_id);
    const outflow = moves.filter((m) => (m.move_type === "sale" || m.move_type === "project_issue") && new Date(m.created_at).getTime() >= since);
    const returns = moves.filter((m) => m.move_type === "sale_return" && new Date(m.created_at).getTime() >= since).reduce((a, m) => a + m.qty, 0);
    const sold = Math.max(0, -outflow.reduce((a, m) => a + m.qty, 0) - returns);
    const pos = db.purchase_orders.filter((o) => o.lines.some((l) => l.product_id === p.id));
    const leads = pos.filter((o) => o.milestones.raised && o.milestones.received).map((o) => Math.max(1, Math.round((new Date(o.milestones.received!).getTime() - new Date(o.milestones.raised!).getTime()) / DAY)));
    const supplier = db.suppliers.find((s) => s.id === p.supplier_id);
    const fallback = supplier?.supplier_type === "Overseas" ? 30 : 7;
    const leadTime = leads.length ? Math.round(leads.reduce((a, b) => a + b, 0) / leads.length) : fallback;
    const open = ["PO raised", "Shipped", "At customs", "Part received"];
    const incoming = pos.filter((o) => open.includes(o.status)).reduce((a, o) => a + o.lines.filter((l) => l.product_id === p.id).reduce((b, l) => b + l.qty - l.received_qty, 0), 0);
    const have = onHand(db, p.id, input.warehouse_id);
    const r = forecastReorder({ onHand: have, soldInWindow: sold, windowDays, incoming, leadTimeDays: leadTime, reorderLevel: p.reorder_level ?? 0 });
    return {
      product: { id: p.id, name: p.name, sku: p.sku, unit: p.unit ?? "Piece" }, warehouse: whName(db, input.warehouse_id), on_hand: have, incoming, sold, window_days: windowDays,
      sale_moves: outflow.length, lead_time_days: leadTime, lead_source: leads.length ? `${leads.length} received purchase order${leads.length > 1 ? "s" : ""}` : `${supplier?.supplier_type ?? "Local"} supplier default`,
      purchase_orders: pos.length, reorder_level: p.reorder_level ?? 0, supplier: supplier?.name, ...r,
    };
  },
};

/** Who may use POS without requiring a sign-in check at call sites. */
export const posAccess = () => { const u = requireUser(); return { roles: u.roles }; };
