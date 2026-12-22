import { INV_ACCESS } from "@/lib/rules/roles";
import { nextNumberError, seriesRows } from "@/lib/rules/numbering";
// api.inventory.dashboard, api.salesBook, api.quotations.toSalesOrder, api.sales.orderToInvoice, api.projects.issueMaterials,
// api.parties.*, api.reports.*, api.invSettings.* — mock implementations over the sales, stock and product stores.
import { ApiError } from "./model";
import { delay, requireRoles, uid } from "./util";
import { costVisible } from "./inventory";
import { onHand, move, audit, poView, goods } from "./stock";
import {
  sdb, tx, prod, priceOf, costOf, whName, customerDue, creditOf, seqNo, getInv, isAdmin, findByPhone, SERVICE_SKU,
  type DB, type InvoiceLine, type PayMethod, type PosCustomer, type SalesInvoice, type SalesOrder, type Company,
} from "./sales";
import type { AppRole } from "../types";
import type { MockUser } from "./model";
import { payStatus, posTotals } from "@/lib/rules/pos";
import { stockCheck } from "@/lib/rules/stock";
import { round2 } from "@/lib/rules/money";
import { agingSummary, salesSummary, deadStock, returnRate, ageDays, marginPct, type SaleLineFact } from "@/lib/rules/reports";

const DAY = 86400000;
const nowIso = () => new Date().toISOString();
const INV: AppRole[] = INV_ACCESS.dashboard;
const SALES: AppRole[] = INV_ACCESS.sales;
const CONVERT: AppRole[] = ["admin", "sales_manager", "accounts"];
const ISSUE: AppRole[] = ["admin", "store_manager", "engineer"];
const PARTIES: AppRole[] = INV_ACCESS.parties;
const SUPPLIER_VIEW: AppRole[] = ["admin", "accounts", "store_manager"];
const REPORTS: AppRole[] = INV_ACCESS.reports;

const seeCost = (u: MockUser, db: DB) => costVisible(u.roles, db.role_permissions);
const custName = (db: DB, id: string) => db.customers.find((c) => c.id === id)?.name ?? "Customer";
const balanceOf = (db: DB, i: SalesInvoice) => round2(Math.max(0, i.total - i.paid - creditOf(db, i.id)));
const statusOf = (db: DB, i: SalesInvoice) => (balanceOf(db, i) <= 0 ? "Paid" : i.paid + creditOf(db, i.id) > 0 ? "Partial" : "Due");
const since = (days: number) => Date.now() - days * DAY;
const startToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const categoryOf = (db: DB, product_id: string) => {
  const p = prod(db, product_id);
  return db.inv_categories.find((c) => c.id === p?.category_id)?.name ?? "Services";
};
const net = (i: SalesInvoice) => round2(i.subtotal - i.discount);
const productLines = (i: SalesInvoice) => i.lines.filter((l) => l.sku !== SERVICE_SKU);

/** Net sale facts (sales before VAT after discount and returns, cost at landed price). */
function saleFacts(db: DB, fromMs: number): SaleLineFact[] {
  const out: SaleLineFact[] = [];
  for (const i of db.sales_invoices) {
    if (new Date(i.created_at).getTime() < fromMs) continue;
    const share = i.subtotal ? (i.subtotal - i.discount) / i.subtotal : 1;
    for (const l of i.lines) {
      const q = l.qty - (l.returned_qty ?? 0);
      if (q <= 0) continue;
      out.push({ product_id: l.product_id || l.sku, name: l.name, category: l.sku === SERVICE_SKU ? "Services" : categoryOf(db, l.product_id), qty: q, sales: round2(q * l.price * share), cost: round2(q * (l.cost ?? 0)) });
    }
  }
  return out;
}
function returnsSince(db: DB, fromMs: number) {
  return round2(db.sale_docs.filter((d) => d.kind === "credit_note" && new Date(d.at).getTime() >= fromMs).reduce((a, d) => a + (d.amount ?? 0), 0));
}
function stockRows(db: DB) {
  return db.products.filter((p) => !p.deleted_at && p.is_active !== false).map((p) => {
    const by: Record<string, number> = {};
    for (const w of db.warehouses) by[w.id] = onHand(db, p.id, w.id);
    const total = Object.values(by).reduce((a, b) => a + b, 0);
    return { p, by, total, cost: costOf(db, p.id), retail: priceOf(db, p.id, "retail"), category: categoryOf(db, p.id) };
  });
}
function soldPerDay(db: DB, product_id: string) {
  const from = since(30);
  let q = 0;
  for (const i of db.sales_invoices) if (new Date(i.created_at).getTime() >= from) for (const l of i.lines) if (l.product_id === product_id) q += l.qty - (l.returned_qty ?? 0);
  return q / 30;
}
function openPayables(db: DB) {
  return db.purchase_orders.map((p) => poView(db, p)).filter((p) => p.payable > 0);
}

// ---------- Inventory dashboard ----------
export const inventoryDashboard = {
  async dashboard() {
    await delay(100, 220);
    const u = requireRoles(INV);
    const db = sdb();
    const cost = seeCost(u, db);
    const today = db.sales_invoices.filter((i) => new Date(i.created_at).getTime() >= startToday());
    const facts = saleFacts(db, since(30));
    const sum = salesSummary(facts);
    const rows = stockRows(db);
    const low = rows.filter((r) => r.total <= (r.p.reorder_level ?? 0)).sort((a, b) => a.total / Math.max(1, a.p.reorder_level ?? 1) - b.total / Math.max(1, b.p.reorder_level ?? 1));
    const runOut = low.filter((r) => { const rate = soldPerDay(db, r.p.id); return r.total === 0 || (rate > 0 && r.total / rate <= 7); }).length;
    // 7-day series: sales before VAT and purchase goods value by day.
    const days = Array.from({ length: 7 }, (_, k) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - k)); return d; });
    const series = days.map((d, k) => {
      const a = d.getTime(), b = a + DAY;
      const s = db.sales_invoices.filter((i) => { const t = new Date(i.created_at).getTime(); return t >= a && t < b; }).reduce((x, i) => x + net(i), 0);
      const p = db.purchase_orders.filter((o) => o.status !== "Cancelled" && (() => { const t = new Date(o.date).getTime(); return t >= a && t < b; })()).reduce((x, o) => x + goods(o), 0);
      return { label: k === 6 ? "Today" : d.toLocaleDateString("en-GB", { weekday: "short" }), sales: round2(s), purchases: round2(p) };
    });
    const openInv = db.sales_invoices.filter((i) => balanceOf(db, i) > 0);
    const pay = openPayables(db);
    const byWh = db.warehouses.map((w) => ({ name: w.name.replace(/ warehouse$/i, ""), value: round2(rows.reduce((a, r) => a + (r.by[w.id] ?? 0) * r.cost, 0)) }));
    const catMap = new Map<string, number>();
    for (const r of rows) catMap.set(r.category, (catMap.get(r.category) ?? 0) + r.total * r.cost);
    const top = salesSummary(facts.map((f) => ({ ...f, product_id: f.name.includes("cartridge") ? "cartridges" : f.product_id, name: f.name.includes("cartridge") ? "Cartridges" : f.name })), 5).top;
    const view = {
      can_see_cost: cost,
      today: { total: round2(today.reduce((a, i) => a + i.total, 0)), count: today.length, pos: today.filter((i) => (i.channel ?? "POS") === "POS").length },
      sales_30: sum.sales,
      low_count: low.length, run_out_week: runOut,
      low: low.slice(0, 6).map((r) => ({ id: r.p.id, name: r.p.name, sku: r.p.sku, by: r.by, total: r.total, reorder: r.p.reorder_level ?? 0, suggest: Math.max(1, (r.p.max_stock ?? (r.p.reorder_level ?? 0) * 2) - r.total), supplier_id: r.p.supplier_id })),
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name.replace(/ warehouse$/i, "") })),
      series,
      receivable: { amount: round2(openInv.reduce((a, i) => a + balanceOf(db, i), 0)), count: openInv.length },
      payable: { amount: round2(pay.reduce((a, p) => a + p.payable, 0)), count: pay.length },
      recent: [...db.sales_invoices].sort((a, b) => b.number.localeCompare(a.number)).slice(0, 4).map((i) => ({ id: i.id, number: i.number, customer: custName(db, i.customer_id).replace(/ Ltd\.?$/, ""), total: i.total, status: statusOf(db, i) })),
      top_selling: top.map((t) => ({ name: t.name, sales: t.sales })),
    };
    if (!cost) return view;
    return {
      ...view,
      profit_30: sum.profit, margin_30: sum.margin,
      stock_cost: round2(rows.reduce((a, r) => a + r.total * r.cost, 0)), stock_retail: round2(rows.reduce((a, r) => a + r.total * r.retail, 0)),
      by_warehouse: byWh,
      by_category: [...catMap].map(([name, value]) => ({ name, value: round2(value) })).sort((a, b) => b.value - a.value).slice(0, 5),
    };
  },
};

// ---------- Sales and returns ----------
function invoiceRow(db: DB, i: SalesInvoice) {
  return { id: i.id, number: i.number, customer: custName(db, i.customer_id).replace(/ Ltd\.?$/, ""), customer_id: i.customer_id, date: i.created_at, channel: i.channel ?? "POS", total: i.total, due: balanceOf(db, i), status: statusOf(db, i), warehouse: whName(db, i.warehouse_id) };
}
export const salesBook = {
  async overview() {
    await delay(100, 220);
    const u = requireRoles(SALES);
    const db = sdb();
    const today = db.sales_invoices.filter((i) => new Date(i.created_at).getTime() >= startToday());
    const s30 = db.sales_invoices.filter((i) => new Date(i.created_at).getTime() >= since(30)).reduce((a, i) => a + net(i), 0);
    const open = db.sales_invoices.filter((i) => balanceOf(db, i) > 0);
    const ret = returnsSince(db, since(30));
    const invoices = [...db.sales_invoices].sort((a, b) => b.number.localeCompare(a.number)).map((i) => invoiceRow(db, i));
    return {
      kpi: { today: round2(today.reduce((a, i) => a + i.total, 0)), today_count: today.length, sales_30: round2(s30), dues: round2(open.reduce((a, i) => a + balanceOf(db, i), 0)), open_count: open.length, returns_30: ret, return_rate: returnRate(ret, s30) },
      invoices,
      orders: (db.sales_orders ?? []).slice().reverse().map((o) => ({ id: o.id, number: o.number, customer: custName(db, o.customer_id), date: o.created_at, warehouse: whName(db, o.warehouse_id), total: posTotals(o.lines, 0, db.company.vat_rate).total, status: o.status, invoice: o.invoice_id ? db.sales_invoices.find((i) => i.id === o.invoice_id)?.number : undefined })),
      returns: db.sale_docs.filter((d) => d.kind === "credit_note").slice().reverse().map((d) => ({ id: d.id, number: d.number, invoice: db.sales_invoices.find((i) => i.id === d.invoice_id)?.number ?? "", customer: custName(db, db.sales_invoices.find((i) => i.id === d.invoice_id)?.customer_id ?? ""), date: d.at, outcome: d.outcome ?? "Credit note", amount: d.amount ?? 0, items: d.lines.reduce((a, l) => a + l.qty, 0) })),
      challans: db.sale_docs.filter((d) => d.kind === "challan").slice().reverse().map((d) => ({ id: d.id, number: d.number, invoice: db.sales_invoices.find((i) => i.id === d.invoice_id)?.number ?? "", invoice_id: d.invoice_id, customer: custName(db, db.sales_invoices.find((i) => i.id === d.invoice_id)?.customer_id ?? ""), date: d.at, items: d.lines.reduce((a, l) => a + l.qty, 0) })),
      ready: (db.quotations ?? []).filter((q) => q.status === "Accepted").map((q) => ({ id: q.id, number: q.number, customer: custName(db, q.customer_id).replace(/ Ltd\.?$/, ""), total: posTotals([...q.lines, { qty: 1, price: q.service }], 0, db.company.vat_rate).total })),
      projects: (db.projects ?? []).map((p) => ({ id: p.id, number: p.number, name: p.name, materials: p.materials.map((m) => ({ ...m })) })),
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })),
      can: { convert: u.roles.some((r) => CONVERT.includes(r)), issue: u.roles.some((r) => ISSUE.includes(r)), returns: u.roles.some((r) => ["admin", "accounts", "store_manager"].includes(r)) },
    };
  },
  async invoiceLines(input: { invoice_id: string }) {
    await delay(60, 120);
    requireRoles(SALES);
    const db = sdb();
    const i = getInv(db, input.invoice_id);
    return { id: i.id, number: i.number, customer: custName(db, i.customer_id), paid: i.paid, lines: productLines(i).map((l) => ({ product_id: l.product_id, name: l.name, sku: l.sku, qty: l.qty, returnable: l.qty - (l.returned_qty ?? 0), price: l.price })) };
  },
};

export const quotations = {
  /** Accepted CRM quotation becomes an open sales order for one warehouse. */
  async toSalesOrder(input: { quotation_id: string; warehouse_id: string }) {
    await delay();
    const u = requireRoles(CONVERT);
    return tx((db) => {
      const q = (db.quotations ?? []).find((x) => x.id === input.quotation_id);
      if (!q) throw new ApiError("not_found", "Quotation not found.");
      if (q.status !== "Accepted") throw new ApiError("invalid", `${q.number} is already converted.`);
      if (!db.warehouses.some((w) => w.id === input.warehouse_id)) throw new ApiError("invalid", "Choose a warehouse.");
      const y = new Date().getFullYear();
      const key = `SO-${y}`;
      const seq = (db.counters[key] ?? 0) + 1;
      db.counters = { ...db.counters, [key]: seq };
      const lines: InvoiceLine[] = [...q.lines.map((l) => ({ ...l, cost: costOf(db, l.product_id) })), ...(q.service ? [{ product_id: "", name: "Installation and commissioning", sku: SERVICE_SKU, unit: "Job", qty: 1, price: q.service, cost: 0 }] : [])];
      const o: SalesOrder = { id: uid("so"), number: `SO-${y}-${String(seq).padStart(4, "0")}`, quotation_id: q.id, customer_id: q.customer_id, warehouse_id: input.warehouse_id, lines, status: "Open", created_at: nowIso(), by_name: u.full_name };
      (db.sales_orders ??= []).push(o);
      q.status = "Converted"; q.order_id = o.id;
      audit(db, u, "quotation_to_order", "sales_orders", `${q.number} → ${o.number}`);
      return { id: o.id, number: o.number };
    });
  },
};

export const orders = {
  /** Sales order → invoice. Goods leave the order's warehouse; nothing is paid yet. */
  async orderToInvoice(input: { order_id: string }) {
    await delay();
    const u = requireRoles(CONVERT);
    return tx((db) => {
      const o = (db.sales_orders ?? []).find((x) => x.id === input.order_id);
      if (!o) throw new ApiError("not_found", "Sales order not found.");
      if (o.status !== "Open") throw new ApiError("invalid", `${o.number} is already invoiced.`);
      for (const l of o.lines) {
        if (l.sku === SERVICE_SKU) continue;
        const have = onHand(db, l.product_id, o.warehouse_id);
        if (!stockCheck(have, -l.qty, false).ok) throw new ApiError("insufficient_stock", `${l.name}: only ${have} in stock at ${whName(db, o.warehouse_id)}.`);
      }
      const t = posTotals(o.lines, 0, db.company.vat_rate);
      const number = seqNo(db, "INV");
      const inv: SalesInvoice = { id: number.toLowerCase(), number, customer_id: o.customer_id, warehouse_id: o.warehouse_id, price_list: "project", lines: o.lines, subtotal: t.subtotal, discount: 0, vat_rate: db.company.vat_rate, vat: t.vat, total: t.total, cost_total: round2(t.taxable - t.profit), paid: 0, cashier_id: u.id, cashier_name: u.full_name, created_at: nowIso(), channel: "Order", order_id: o.id };
      db.sales_invoices.push(inv);
      for (const l of o.lines) if (l.sku !== SERVICE_SKU) move(db, u, { product_id: l.product_id, warehouse_id: o.warehouse_id, qty: -l.qty, move_type: "sale", ref_type: "invoice", ref_id: inv.id, ref_label: number, unit_cost: l.cost });
      o.status = "Invoiced"; o.invoice_id = inv.id;
      audit(db, u, "order_to_invoice", "sales_invoices", `${o.number} → ${number}, total ${t.total}`);
      return { id: inv.id, number };
    });
  },
};

export const projectJobs = {
  async issueMaterials(input: { project_id: string; warehouse_id: string; lines: { product_id: string; qty: number }[] }) {
    await delay();
    const u = requireRoles(ISSUE);
    const lines = input.lines.filter((l) => l.qty > 0);
    if (!lines.length) throw new ApiError("invalid", "Enter a quantity for at least one item.");
    return tx((db) => {
      const p = (db.projects ?? []).find((x) => x.id === input.project_id);
      if (!p) throw new ApiError("not_found", "Project not found.");
      if (!isAdmin(u) && u.warehouse_id && u.roles.includes("store_manager") && u.warehouse_id !== input.warehouse_id) throw new ApiError("forbidden", "You can only issue from your own warehouse.");
      for (const l of lines) {
        const m = p.materials.find((x) => x.product_id === l.product_id);
        if (!m) throw new ApiError("invalid", "That item is not on the project's material list.");
        if (!Number.isInteger(l.qty) || l.qty > m.planned - m.issued) throw new ApiError("invalid", `${m.name}: only ${m.planned - m.issued} left to issue.`);
        const have = onHand(db, l.product_id, input.warehouse_id);
        if (!stockCheck(have, -l.qty, false).ok) throw new ApiError("insufficient_stock", `${m.name}: only ${have} in stock at ${whName(db, input.warehouse_id)}.`);
      }
      for (const l of lines) {
        const m = p.materials.find((x) => x.product_id === l.product_id)!;
        m.issued += l.qty;
        move(db, u, { product_id: l.product_id, warehouse_id: input.warehouse_id, qty: -l.qty, move_type: "project_issue", ref_type: "project", ref_id: p.id, ref_label: `${p.number} · ${p.name}`, unit_cost: costOf(db, l.product_id) });
      }
      p.issues.push({ id: uid("iss"), warehouse_id: input.warehouse_id, lines, at: nowIso(), by_name: u.full_name });
      audit(db, u, "project_issue", "projects", `${p.number}: ${lines.reduce((a, l) => a + l.qty, 0)} items issued from ${whName(db, input.warehouse_id)}`);
      return { ok: true as const, items: lines.reduce((a, l) => a + l.qty, 0) };
    });
  },
};

// ---------- Customers and suppliers ----------
export interface PartyInput { name: string; customer_type?: PosCustomer["customer_type"]; phone?: string; email?: string; city?: string; address?: string; credit_limit?: number }
export interface SupplierInput { name: string; supplier_type: "Local" | "Overseas"; country?: string; phone?: string; email?: string; payment_terms_days?: number }

export const parties = {
  async overview() {
    await delay(100, 220);
    const u = requireRoles(PARTIES);
    const db = sdb();
    const showSup = u.roles.some((r) => SUPPLIER_VIEW.includes(r));
    const customers = db.customers.map((c) => {
      const inv = db.sales_invoices.filter((i) => i.customer_id === c.id);
      const last = inv.map((i) => i.created_at).sort().pop();
      return { id: c.id, name: c.name, type: c.customer_type ?? (c.is_walk_in ? "Cash" : "Individual"), city: c.city ?? c.address ?? "", phone: c.phone, email: c.email, address: c.address, total_sales: round2(inv.reduce((a, i) => a + i.total, 0)), due: customerDue(db, c.id), credit_limit: c.credit_limit, last_bill: last, is_walk_in: !!c.is_walk_in };
    }).sort((a, b) => b.total_sales - a.total_sales);
    const views = db.purchase_orders.map((p) => poView(db, p));
    const suppliers = showSup ? db.suppliers.map((s) => {
      const open = views.filter((p) => p.supplier_id === s.id && p.payable > 0).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
      return { id: s.id, name: s.name, type: s.supplier_type ?? "Local", country: s.country ?? "", terms: s.payment_terms_days ?? 0, payable: round2(open.reduce((a, p) => a + p.payable, 0)), next_due: open[0]?.due_date, bought: round2(views.filter((p) => p.supplier_id === s.id && p.status !== "Cancelled").reduce((a, p) => a + p.amount, 0)) };
    }) : [];
    const openInv = db.sales_invoices.filter((i) => balanceOf(db, i) > 0);
    return {
      customers, suppliers, can_see_suppliers: showSup,
      can_receive: u.roles.some((r) => ["admin", "accounts"].includes(r)),
      kpi: { customers: customers.length, dealers: customers.filter((c) => c.type === "Dealer").length, suppliers: db.suppliers.length, overseas: db.suppliers.filter((s) => s.supplier_type === "Overseas").length, to_collect: round2(openInv.reduce((a, i) => a + balanceOf(db, i), 0)), to_pay: showSup ? round2(views.reduce((a, p) => a + p.payable, 0)) : undefined },
      aging: agingSummary(openInv.map((i) => ({ date: i.created_at, balance: balanceOf(db, i) }))),
      suppliers_to_pay: suppliers.filter((s) => s.payable > 0).sort((a, b) => b.payable - a.payable),
    };
  },
  /** Customer ledger: invoices, receipts and credit notes, newest first. */
  async ledger(input: { customer_id: string }) {
    await delay(60, 140);
    requireRoles(PARTIES);
    const db = sdb();
    const c = db.customers.find((x) => x.id === input.customer_id);
    if (!c) throw new ApiError("not_found", "Customer not found.");
    const inv = db.sales_invoices.filter((i) => i.customer_id === c.id);
    const ids = new Set(inv.map((i) => i.id));
    const entries = [
      ...inv.map((i) => ({ id: i.id, kind: "invoice" as const, title: i.number, at: i.created_at, amount: i.total })),
      ...db.sale_payments.filter((p) => ids.has(p.invoice_id)).map((p) => ({ id: p.id, kind: "receipt" as const, title: p.amount < 0 ? `Refund, ${p.method}` : `Payment, ${p.method}`, at: p.at, amount: -p.amount })),
      ...db.sale_docs.filter((d) => d.kind === "credit_note" && ids.has(d.invoice_id) && (d.amount ?? 0) > 0).map((d) => ({ id: d.id, kind: "credit" as const, title: `Credit note ${d.number}`, at: d.at, amount: -(d.amount ?? 0) })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    // Merge same-moment split payments into one receipt line ("Payment, cash and bKash").
    const merged: typeof entries = [];
    for (const e of entries) {
      const prev = merged[merged.length - 1];
      if (prev && e.kind === "receipt" && prev.kind === "receipt" && prev.at === e.at && e.amount < 0 && prev.amount < 0) { prev.amount += e.amount; prev.title = `${prev.title} and ${e.title.replace("Payment, ", "")}`; continue; }
      merged.push({ ...e });
    }
    const billed = round2(inv.reduce((a, i) => a + i.total, 0));
    const due = customerDue(db, c.id);
    return { id: c.id, name: c.name, billed, paid: round2(billed - due), due, credit_limit: c.credit_limit, entries: merged.map((e) => ({ ...e, title: e.title.replace("Payment, Cash", "Payment, cash") })) };
  },
  /** Receipt against a customer: oldest open invoices are paid first. */
  async receivePayment(input: { customer_id: string; amount: number; method: PayMethod; reference?: string }) {
    await delay();
    const u = requireRoles(["admin", "accounts"]);
    if (!(input.amount > 0)) throw new ApiError("invalid", "Enter an amount above 0.");
    return tx((db) => {
      const c = db.customers.find((x) => x.id === input.customer_id);
      if (!c) throw new ApiError("not_found", "Customer not found.");
      const open = db.sales_invoices.filter((i) => i.customer_id === c.id && balanceOf(db, i) > 0).sort((a, b) => a.created_at.localeCompare(b.created_at));
      const due = round2(open.reduce((a, i) => a + balanceOf(db, i), 0));
      if (input.amount > due + 0.005) throw new ApiError("invalid", due ? `${c.name} owes only ${due}.` : `${c.name} owes nothing.`);
      let left = round2(input.amount);
      const at = nowIso();
      const touched: string[] = [];
      for (const i of open) {
        const take = round2(Math.min(left, balanceOf(db, i)));
        i.paid = round2(i.paid + take);
        db.sale_payments.push({ id: uid("pay"), invoice_id: i.id, method: input.method, amount: take, reference: input.reference?.trim() || undefined, at, by_name: u.full_name });
        touched.push(i.number);
        left = round2(left - take);
        if (left <= 0) break;
      }
      audit(db, u, "payment_receive", "sales_invoices", `${c.name}: ${input.method} ${input.amount} on ${touched.join(", ")}`);
      return { ok: true as const, invoices: touched };
    });
  },
  async saveCustomer(input: PartyInput & { id?: string }) {
    await delay();
    const u = requireRoles(["admin", "accounts", "sales_manager", "store_manager"]);
    if (!input.name?.trim()) throw new ApiError("invalid", "Customer name is required.");
    if (input.credit_limit !== undefined && (!(input.credit_limit >= 0))) throw new ApiError("invalid", "Credit limit cannot be negative.");
    return tx((db) => {
      const ex = input.id ? db.customers.find((c) => c.id === input.id) : undefined;
      const same = findByPhone(db, input.phone, ex?.id);
      if (same) throw new ApiError("duplicate", `${same.name} already has this mobile number. Open that customer instead of adding a new one.`);
      const c: PosCustomer = ex ?? { id: uid("cus"), name: "", credit_limit: 0, created_at: nowIso(), owner_id: u.id };
      Object.assign(c, { name: input.name.trim(), customer_type: input.customer_type, phone: input.phone?.trim() || undefined, email: input.email?.trim() || undefined, city: input.city?.trim() || undefined, address: input.address?.trim() || undefined, credit_limit: input.credit_limit ?? c.credit_limit });
      if (!ex) db.customers.push(c);
      audit(db, u, ex ? "customer_update" : "customer_create", "customers", `${c.name}`);
      return { id: c.id };
    });
  },
  async saveSupplier(input: SupplierInput) {
    await delay();
    const u = requireRoles(["admin", "accounts", "store_manager"]);
    if (!input.name?.trim()) throw new ApiError("invalid", "Supplier name is required.");
    return tx((db) => {
      const s = { id: uid("sup"), name: input.name.trim(), supplier_type: input.supplier_type, country: input.country?.trim() || (input.supplier_type === "Local" ? "Bangladesh" : "Overseas"), phone: input.phone?.trim() || "", email: input.email?.trim() || "", payment_terms_days: input.payment_terms_days ?? 15 };
      db.suppliers.push(s);
      audit(db, u, "supplier_create", "suppliers", s.name);
      return { id: s.id };
    });
  },
};

// ---------- Reports ----------
export type ReportType = "sales_register" | "purchase_register" | "stock_valuation" | "low_stock_expiry" | "dues_aging" | "vat_summary" | "cashier_sales" | "dead_stock" | "top_products";
export const REPORT_LIST: { type: ReportType; title: string; cost?: boolean }[] = [
  { type: "sales_register", title: "Sales and purchase register" },
  { type: "stock_valuation", title: "Stock valuation by warehouse", cost: true },
  { type: "low_stock_expiry", title: "Low stock and expiry" },
  { type: "dues_aging", title: "Dues aging, customers and suppliers" },
  { type: "vat_summary", title: "VAT summary (monthly)" },
  { type: "cashier_sales", title: "Cashier-wise sales" },
];

function deadRows(db: DB) {
  const last = new Map<string, string>();
  for (const i of db.sales_invoices) for (const l of i.lines) if ((last.get(l.product_id) ?? "") < i.created_at) last.set(l.product_id, i.created_at);
  return deadStock(stockRows(db).map((r) => ({ id: r.p.id, name: r.p.name, sku: r.p.sku, on_hand: r.total, value: round2(r.total * r.cost), last_sale: last.get(r.p.id) })));
}

export const reports = {
  async summary(input: { days?: number } = {}) {
    await delay(100, 220);
    const u = requireRoles(REPORTS);
    const db = sdb();
    const cost = seeCost(u, db);
    const days = input.days ?? 30;
    const facts = saleFacts(db, since(days));
    const s = salesSummary(facts.filter((f) => f.category !== "Services"), 5);
    const vat = round2(db.sales_invoices.filter((i) => new Date(i.created_at).getTime() >= since(days)).reduce((a, i) => a + i.vat, 0));
    const dead = deadRows(db);
    const byCat = [...s.byCategory];
    const base = {
      days, can_see_cost: cost, sales: s.sales, vat, vat_rate: db.company.vat_rate,
      sales_by_category: byCat.sort((a, b) => b.sales - a.sales).slice(0, 5).map((c) => ({ name: c.category, value: c.sales })),
      top: s.top.map((t) => ({ name: t.name, qty: t.qty, sales: t.sales, ...(cost ? { cost: t.cost, profit: t.profit, margin: t.margin } : {}) })),
      top_total: { sales: s.topTotal.sales, ...(cost ? { cost: s.topTotal.cost, profit: s.topTotal.profit, margin: s.topTotal.margin } : {}) },
      reports: REPORT_LIST.filter((r) => cost || !r.cost),
      dead: { count: dead.count, ...(cost ? { value: dead.value } : {}) },
    };
    if (!cost) return base;
    return { ...base, cogs: s.cost, profit: s.profit, margin: s.margin, profit_by_category: [...s.byCategory].sort((a, b) => b.profit - a.profit).slice(0, 5).map((c) => ({ name: c.category, value: c.profit })) };
  },
  /** One report as a flat table, for screen, Excel and PDF. Cost columns only when the role may see cost. */
  async table(input: { type: ReportType; days?: number }) {
    await delay(80, 180);
    const u = requireRoles(REPORTS);
    const db = sdb();
    const cost = seeCost(u, db);
    const days = input.days ?? 30;
    const from = since(days);
    const d = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    const inRange = db.sales_invoices.filter((i) => new Date(i.created_at).getTime() >= from).sort((a, b) => a.number.localeCompare(b.number));
    switch (input.type) {
      case "sales_register": {
        const sales = inRange.map((i) => ["Sale", i.number, d(i.created_at), custName(db, i.customer_id), net(i), i.vat, i.total, ...(cost ? [round2(net(i) - i.cost_total)] : [])]);
        const buys = db.purchase_orders.filter((p) => new Date(p.date).getTime() >= from && p.status !== "Cancelled").map((p) => ["Purchase", p.number, d(p.date), db.suppliers.find((s) => s.id === p.supplier_id)?.name ?? "", goods(p), 0, goods(p), ...(cost ? [""] : [])]);
        return { title: "Sales and purchase register", columns: ["Type", "Number", "Date", "Party", "Before VAT", "VAT", "Total", ...(cost ? ["Profit"] : [])], rows: [...sales, ...buys] };
      }
      case "stock_valuation": {
        if (!cost) throw new ApiError("forbidden", "Stock valuation needs purchase price access.");
        const rows = stockRows(db);
        return { title: "Stock valuation by warehouse", columns: ["SKU", "Product", ...db.warehouses.map((w) => w.name), "Total qty", "Purchase price", "Value at cost", "Value at sale price"], rows: rows.map((r) => [r.p.sku, r.p.name, ...db.warehouses.map((w) => r.by[w.id] ?? 0), r.total, r.cost, round2(r.total * r.cost), round2(r.total * r.retail)]) };
      }
      case "low_stock_expiry": {
        const low = stockRows(db).filter((r) => r.total <= (r.p.reorder_level ?? 0)).map((r) => ["Low stock", r.p.sku, r.p.name, r.total, r.p.reorder_level ?? 0, ""]);
        const lots = db.stock_lots.filter((l) => l.qty > 0 && ageDays(nowIso(), new Date(l.expiry_date)) <= 90).map((l) => { const p = prod(db, l.product_id); return ["Expiring", p?.sku ?? "", `${p?.name ?? ""} · lot ${l.lot_no}`, l.qty, "", d(l.expiry_date)]; });
        return { title: "Low stock and expiry", columns: ["Alert", "SKU", "Product", "On hand", "Reorder at", "Expiry"], rows: [...low, ...lots] };
      }
      case "dues_aging": {
        const cust = db.sales_invoices.filter((i) => balanceOf(db, i) > 0).map((i) => ["Customer", custName(db, i.customer_id), i.number, d(i.created_at), ageDays(i.created_at), balanceOf(db, i)]);
        const sup = db.purchase_orders.map((p) => poView(db, p)).filter((p) => p.payable > 0).map((p) => ["Supplier", p.supplier, p.number, d(p.date), ageDays(p.date), p.payable]);
        return { title: "Dues aging, customers and suppliers", columns: ["Party type", "Party", "Document", "Date", "Age (days)", "Balance"], rows: [...cust, ...sup] };
      }
      case "vat_summary": {
        const m = new Map<string, { taxable: number; vat: number; n: number }>();
        for (const i of db.sales_invoices) { const k = new Date(i.created_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" }); const x = m.get(k) ?? { taxable: 0, vat: 0, n: 0 }; x.taxable += net(i); x.vat += i.vat; x.n++; m.set(k, x); }
        return { title: "VAT summary (monthly)", columns: ["Month", "Invoices", "Sales before VAT", "VAT collected", "Sales with VAT"], rows: [...m].map(([k, v]) => [k, v.n, round2(v.taxable), round2(v.vat), round2(v.taxable + v.vat)]) };
      }
      case "cashier_sales": {
        const m = new Map<string, { n: number; total: number; cash: number }>();
        for (const i of inRange) { const x = m.get(i.cashier_name) ?? { n: 0, total: 0, cash: 0 }; x.n++; x.total += i.total; x.cash += db.sale_payments.filter((p) => p.invoice_id === i.id && p.method === "Cash").reduce((a, p) => a + p.amount, 0); m.set(i.cashier_name, x); }
        return { title: "Cashier-wise sales", columns: ["Cashier", "Bills", "Sales with VAT", "Cash received"], rows: [...m].map(([k, v]) => [k, v.n, round2(v.total), round2(v.cash)]) };
      }
      case "dead_stock": {
        const dead = deadRows(db);
        return { title: "Dead stock (no sale in 90 days)", columns: ["SKU", "Product", "On hand", "Last sale", ...(cost ? ["Value at cost"] : [])], rows: dead.rows.map((r) => [r.sku, r.name, r.on_hand, r.last_sale ? d(r.last_sale) : "Never", ...(cost ? [r.value] : [])]) };
      }
      case "top_products":
      default: {
        const s = salesSummary(saleFacts(db, from).filter((f) => f.category !== "Services"), 20);
        return { title: `Top products, last ${days} days`, columns: ["Product", "Qty sold", "Sales", ...(cost ? ["Cost", "Profit", "Margin %"] : [])], rows: s.top.map((t) => [t.name, t.qty, t.sales, ...(cost ? [t.cost, t.profit, t.margin] : [])]) };
      }
    }
  },
};

// ---------- Inventory settings ----------
const SETTINGS: AppRole[] = ["admin"];
export const invSettings = {
  async get() {
    await delay(100, 200);
    requireRoles(SETTINGS);
    const db = sdb();
    const y = new Date().getFullYear();
    const lvl = (role: AppRole, res: string) => db.role_permissions.find((p) => p.role === role && p.resource === res)?.level;
    const cost = (role: AppRole) => (lvl(role, "purchase_price") === "view" ? (role === "admin" ? "Full" : "View") : "Hidden");
    return {
      company: { ...db.company },
      next_number: String((db.counters[`INV-${y}`] ?? 0) + 1).padStart(4, "0"), prefix: `INV-${y}-`,
      warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name, code: w.code, kind: db.branches.find((b) => b.id === w.branch_id)?.name ?? "", users: db.users.filter((u) => u.warehouse_id === w.id || (!u.warehouse_id && u.roles.some((r) => ["admin", "accounts"].includes(r)))).length, is_active: w.is_active !== false, is_default: !!w.is_default })),
      branches: db.branches.map((b) => ({ id: b.id, name: b.name })),
      price_lists: db.price_lists.map((p) => ({ code: p.code, name: p.name, description: p.description })),
      matrix: [
        { module: "POS sale", admin: "Full", store_manager: "None", cashier: "Full", accounts: "View" },
        { module: "Sale price", admin: "Full", store_manager: "Full", cashier: "View", accounts: "View" },
        { module: "Purchase price", admin: cost("admin"), store_manager: cost("store_manager"), cashier: cost("cashier"), accounts: cost("accounts") },
        { module: "Purchases", admin: "Full", store_manager: "Full", cashier: "None", accounts: "Full" },
        { module: "Stock adjust, transfer", admin: "Full", store_manager: "Full", cashier: "None", accounts: "View" },
        { module: "Reports", admin: "Full", store_manager: "Own warehouse", cashier: "None", accounts: "Full" },
        { module: "Users and settings", admin: "Full", store_manager: "None", cashier: "None", accounts: "None" },
      ],
    };
  },
  async saveCompany(patch: Partial<Company>) {
    await delay();
    const u = requireRoles(SETTINGS);
    if (patch.vat_rate !== undefined && !(patch.vat_rate >= 0 && patch.vat_rate <= 100)) throw new ApiError("invalid", "VAT rate must be between 0 and 100.");
    if (patch.discount_limit_pct !== undefined && !(patch.discount_limit_pct >= 0 && patch.discount_limit_pct <= 100)) throw new ApiError("invalid", "Discount limit must be between 0 and 100%.");
    if (patch.pay_methods && !patch.pay_methods.length) throw new ApiError("invalid", "Keep at least one payment method on.");
    if (patch.legal_name !== undefined && !patch.legal_name.trim()) throw new ApiError("invalid", "Legal name is required.");
    return tx((db) => {
      const changed = Object.keys(patch).filter((k) => JSON.stringify((db.company as unknown as Record<string, unknown>)[k]) !== JSON.stringify((patch as Record<string, unknown>)[k]));
      db.company = { ...db.company, ...patch };
      if (changed.length) audit(db, u, "settings_update", "company", `Changed ${changed.join(", ").replace(/_/g, " ")}`);
      return { ...db.company };
    });
  },
  async setNextNumber(input: { next: number }) {
    await delay();
    const u = requireRoles(SETTINGS);
    if (!Number.isInteger(input.next) || input.next < 1) throw new ApiError("invalid", "Next number must be a whole number above 0.");
    return tx((db) => {
      const y = new Date().getFullYear();
      const key = `INV-${y}`;
      const used = Math.max(0, ...db.sales_invoices.filter((i) => i.number.startsWith(`INV-${y}-`)).map((i) => Number(i.number.slice(-4))));
      if (input.next <= used) throw new ApiError("invalid", `INV-${y}-${String(used).padStart(4, "0")} is already used; choose ${used + 1} or higher.`);
      db.counters = { ...db.counters, [key]: input.next - 1 };
      audit(db, u, "settings_update", "counters", `Next invoice number set to ${input.next}`);
      return { ok: true as const };
    });
  },
  async addWarehouse(input: { name: string; code: string; branch_id: string }) {
    await delay();
    const u = requireRoles(SETTINGS);
    if (!input.name.trim() || !input.code.trim()) throw new ApiError("invalid", "Name and code are required.");
    return tx((db) => {
      if (db.warehouses.some((w) => w.code.toLowerCase() === input.code.trim().toLowerCase())) throw new ApiError("duplicate", "A warehouse with this code exists.");
      const w = { id: uid("wh"), branch_id: input.branch_id, code: input.code.trim().toUpperCase(), name: input.name.trim(), kind: "store" as const, is_active: true };
      db.warehouses.push(w);
      audit(db, u, "warehouse_create", "warehouses", `Added ${w.name}`);
      return { id: w.id };
    });
  },
  async addBranch(input: { name: string; code: string; address?: string }) {
    await delay();
    const u = requireRoles(SETTINGS);
    if (!input.name.trim() || !input.code.trim()) throw new ApiError("invalid", "Name and code are required.");
    return tx((db) => {
      if (db.branches.some((b) => b.code.toLowerCase() === input.code.trim().toLowerCase())) throw new ApiError("duplicate", "A branch with this code exists.");
      const b = { id: uid("br"), code: input.code.trim().toUpperCase(), name: input.name.trim(), address: input.address?.trim() ?? "", is_active: true };
      db.branches.push(b);
      audit(db, u, "branch_create", "branches", `Added ${b.name}`);
      return { id: b.id };
    });
  },
  async setWarehouseActive(input: { id: string; active: boolean }) {
    await delay();
    const u = requireRoles(SETTINGS);
    return tx((db) => {
      const w = db.warehouses.find((x) => x.id === input.id);
      if (!w) throw new ApiError("not_found", "Warehouse not found.");
      if (!input.active && w.is_default) throw new ApiError("invalid", "The main warehouse cannot be turned off.");
      w.is_active = input.active;
      audit(db, u, "warehouse_update", "warehouses", `${w.name} ${input.active ? "turned on" : "turned off"}`);
      return { ok: true as const };
    });
  },
  async numbering() {
    await delay(100, 200);
    requireRoles(SETTINGS);
    const db = sdb();
    return seriesRows(db.counters, new Date().getFullYear());
  },
  async setSeriesNext(input: { key: string; next: number }) {
    await delay();
    const u = requireRoles(SETTINGS);
    return tx((db) => {
      const e = nextNumberError(db.counters[input.key] ?? 0, input.next);
      if (e) throw new ApiError("invalid", e);
      db.counters = { ...db.counters, [input.key]: input.next - 1 };
      audit(db, u, "settings_update", "counters", `Next ${input.key} number set to ${input.next}`);
      return { ok: true as const };
    });
  },
  async renamePriceList(input: { code: string; name: string; description?: string }) {
    await delay();
    const u = requireRoles(SETTINGS);
    if (!input.name.trim()) throw new ApiError("invalid", "Name is required.");
    return tx((db) => {
      const p = db.price_lists.find((x) => x.code === input.code);
      if (!p) throw new ApiError("not_found", "Price list not found.");
      p.name = input.name.trim(); if (input.description !== undefined) p.description = input.description;
      audit(db, u, "settings_update", "price_lists", `Price list ${p.code} renamed to ${p.name}`);
      return { ok: true as const };
    });
  },
};

export { marginPct };
