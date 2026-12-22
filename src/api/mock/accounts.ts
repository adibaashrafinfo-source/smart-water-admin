// api.accounts.*: the Accounts Manager's numbers. Sales, profit, expenses, money in and out, dues.
// Everything is computed from the same invoices, payments, purchases and expenses the other screens use.
import { ApiError } from "./model";
import { transaction } from "./db";
import { delay, requireRoles, uid } from "./util";
import { round2 } from "@/lib/rules/money";
import { agingSummary, marginPct } from "@/lib/rules/reports";
import { sdb, SERVICE_SKU, type DB, type SalesInvoice } from "./sales";
import { seedHr } from "./hr";
import { purchases } from "./stock";

const ROLES = ["admin", "accounts"] as const;
const access = () => requireRoles([...ROLES]);

export const EXPENSE_CATEGORIES = ["Office rent", "Electricity & water", "Internet & phone", "Transport & fuel", "Marketing", "Office supplies", "Repair & maintenance", "Tax & fees", "Food & entertainment", "Salary", "Other"] as const;
const PAY_VIA = ["Cash", "Bank", "bKash", "Nagad", "Card"];

export interface Expense { id: string; date: string; category: string; amount: number; paid_via: string; payee?: string | undefined; note?: string | undefined; payroll_month?: string | undefined; by_name: string; created_at: string }

type ADB = DB & { acc_expenses: Expense[]; hr_v?: number };
type Range = { from: string; to: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (s: string) => s.slice(0, 10);

function range(input?: { from?: string; to?: string }): Range {
  const now = new Date();
  const from = input?.from && /^\d{4}-\d{2}-\d{2}$/.test(input.from) ? input.from : iso(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = input?.to && /^\d{4}-\d{2}-\d{2}$/.test(input.to) ? input.to : iso(now);
  if (from > to) throw new ApiError("invalid", "The start date is after the end date.");
  return { from, to };
}
const inR = (r: Range, at: string) => day(at) >= r.from && day(at) <= r.to;

/** Reads the shared database after making sure Accounts' own collections exist (demo expenses seed once). */
function adb(): ADB {
  const db = sdb() as ADB;
  if (db.hr_v !== 1 || !Array.isArray(db.acc_expenses)) return transaction((d) => { seedHr(d as never); return d as ADB; });
  return db;
}

const custName = (db: DB, id: string) => db.customers.find((c) => c.id === id)?.name ?? "Customer";
const categoryOf = (db: DB, product_id: string) => db.inv_categories.find((c) => c.id === db.products.find((p) => p.id === product_id)?.category_id)?.name ?? "Services";
const creditOf = (db: DB, invoiceId: string) => round2(db.sale_docs.filter((d) => d.kind === "credit_note" && d.invoice_id === invoiceId).reduce((a, d) => a + (d.amount ?? 0), 0));
const balanceOf = (db: DB, i: SalesInvoice) => round2(Math.max(0, i.total - i.paid - creditOf(db, i.id)));

interface Fact { invoice: SalesInvoice; product_id: string; name: string; category: string; qty: number; sales: number; cost: number }

/** Net sale lines inside the range: before VAT, after discount, returned quantities removed, cost at landed price. */
function facts(db: DB, r: Range): Fact[] {
  const out: Fact[] = [];
  for (const i of db.sales_invoices) {
    if (!inR(r, i.created_at)) continue;
    const share = i.subtotal ? (i.subtotal - i.discount) / i.subtotal : 1;
    for (const l of i.lines) {
      const q = l.qty - (l.returned_qty ?? 0);
      if (q <= 0) continue;
      out.push({ invoice: i, product_id: l.product_id || l.sku, name: l.name, category: l.sku === SERVICE_SKU ? "Services" : categoryOf(db, l.product_id), qty: q, sales: round2(q * l.price * share), cost: round2(q * (l.cost ?? 0)) });
    }
  }
  return out;
}

const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));
const group = <T>(rows: T[], key: (r: T) => string) => { const m = new Map<string, T[]>(); for (const r of rows) { const k = key(r); (m.get(k) ?? m.set(k, []).get(k)!).push(r); } return m; };

function monthsBack(to: string, n: number): string[] {
  const [y, m] = to.slice(0, 7).split("-").map(Number) as [number, number];
  return Array.from({ length: n }, (_, k) => { const d = new Date(y, m - 1 - (n - 1 - k), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
}
const monthRange = (m: string): Range => { const [y, mo] = m.split("-").map(Number) as [number, number]; return { from: `${m}-01`, to: `${m}-${String(new Date(y, mo, 0).getDate()).padStart(2, "0")}` }; };

function totals(db: ADB, r: Range) {
  const f = facts(db, r);
  const invs = db.sales_invoices.filter((i) => inR(r, i.created_at));
  const net_sales = sum(f.map((x) => x.sales)), cogs = sum(f.map((x) => x.cost));
  const expenses = db.acc_expenses.filter((e) => inR(r, e.date));
  const exp = sum(expenses.map((e) => e.amount));
  const returns = sum(db.sale_docs.filter((d) => d.kind === "credit_note" && inR(r, d.at)).map((d) => d.amount ?? 0));
  return {
    facts: f, invoices: invs, net_sales, cogs, gross_profit: round2(net_sales - cogs), expenses, expense_total: exp, returns,
    billed: sum(invs.map((i) => i.total)), vat: sum(invs.map((i) => i.vat)), discount: sum(invs.map((i) => i.discount)),
  };
}

export const accounts = {
  async overview(input: { from?: string; to?: string } = {}) {
    await delay(); access();
    const db = adb(), r = range(input), t = totals(db, r);
    const salary = sum(t.expenses.filter((e) => e.category === "Salary").map((e) => e.amount));
    const byCat = [...group(t.expenses, (e) => e.category)].map(([name, rows]) => ({ name, amount: sum(rows.map((e) => e.amount)) })).sort((a, b) => b.amount - a.amount);
    const collected = db.sale_payments.filter((p) => inR(r, p.at));
    const supplierPaid = sum((db.supplier_payments ?? []).filter((p) => inR(r, p.paid_at)).map((p) => p.amount));
    const refunds = sum(db.sale_docs.filter((d) => d.kind === "credit_note" && d.outcome === "Refund" && inR(r, d.at)).map((d) => d.amount ?? 0));
    const open = db.sales_invoices.map((i) => ({ i, bal: balanceOf(db, i) })).filter((x) => x.bal > 0);
    const pos = await purchases.list({}) as Array<{ outstanding: number; status: string }>;
    const payable = sum(pos.filter((p) => p.status !== "Cancelled").map((p) => p.outstanding));
    const series = monthsBack(r.to, 6).map((m) => {
      const x = totals(db, monthRange(m));
      return { month: m, sales: x.net_sales, profit: x.gross_profit, expenses: x.expense_total, net: round2(x.gross_profit - x.expense_total) };
    });
    const prod = [...group(t.facts, (x) => x.name)].map(([name, rows]) => { const s = sum(rows.map((x) => x.sales)), c = sum(rows.map((x) => x.cost)); return { name, qty: sum(rows.map((x) => x.qty)), sales: s, profit: round2(s - c), margin: marginPct(s, c) }; }).sort((a, b) => b.profit - a.profit).slice(0, 6);
    const cust = [...group(t.facts, (x) => x.invoice.customer_id)].map(([id, rows]) => ({ name: custName(db, id), invoices: new Set(rows.map((x) => x.invoice.id)).size, sales: sum(rows.map((x) => x.sales)) })).sort((a, b) => b.sales - a.sales).slice(0, 6);
    return {
      period: r,
      sales: { net: t.net_sales, billed: t.billed, vat: t.vat, discount: t.discount, returns: t.returns, invoices: t.invoices.length },
      cogs: t.cogs, gross_profit: t.gross_profit, margin: marginPct(t.net_sales, t.cogs),
      expenses: { total: t.expense_total, salary, other: round2(t.expense_total - salary), by_category: byCat },
      net_profit: round2(t.gross_profit - t.expense_total),
      money: {
        collected: sum(collected.map((p) => p.amount)), paid_suppliers: supplierPaid, paid_expenses: t.expense_total, refunds,
        by_method: [...group(collected, (p) => p.method)].map(([method, rows]) => ({ method, amount: sum(rows.map((p) => p.amount)) })).sort((a, b) => b.amount - a.amount),
      },
      receivable: { total: sum(open.map((x) => x.bal)), invoices: open.length, aging: agingSummary(open.map((x) => ({ date: x.i.created_at, balance: x.bal }))) },
      payable: { total: payable },
      series, top_products: prod, top_customers: cust,
    };
  },

  /** Sales and profit table. `by`: day, month, product, category, customer, invoice. */
  async salesReport(input: { from?: string; to?: string; by?: "day" | "month" | "product" | "category" | "customer" | "invoice" } = {}) {
    await delay(); access();
    const db = adb(), r = range(input), by = input.by ?? "day", f = facts(db, r);
    const profitCols = ["Sales (before VAT)", "Cost", "Profit", "Margin %"];
    const agg = (rows: Fact[]) => { const s = sum(rows.map((x) => x.sales)), c = sum(rows.map((x) => x.cost)); return [s, c, round2(s - c), marginPct(s, c)] as const; };
    let columns: string[], rows: Array<Array<string | number>>;
    if (by === "invoice") {
      columns = ["Invoice", "Date", "Customer", "Total (with VAT)", "Paid", "Due", "Profit"];
      rows = db.sales_invoices.filter((i) => inR(r, i.created_at)).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((i) => {
        const ff = f.filter((x) => x.invoice.id === i.id);
        return [i.number, day(i.created_at), custName(db, i.customer_id), i.total, i.paid, balanceOf(db, i), round2(sum(ff.map((x) => x.sales)) - sum(ff.map((x) => x.cost)))];
      });
    } else if (by === "product" || by === "category") {
      columns = [by === "product" ? "Product" : "Category", "Qty sold", ...profitCols];
      rows = [...group(f, (x) => (by === "product" ? x.name : x.category))].map(([k, g]) => [k, sum(g.map((x) => x.qty)), ...agg(g)]).sort((a, b) => Number(b[4]) - Number(a[4]));
    } else if (by === "customer") {
      columns = ["Customer", "Invoices", ...profitCols];
      rows = [...group(f, (x) => custName(db, x.invoice.customer_id))].map(([k, g]) => [k, new Set(g.map((x) => x.invoice.id)).size, ...agg(g)]).sort((a, b) => Number(b[2]) - Number(a[2]));
    } else {
      columns = [by === "month" ? "Month" : "Date", "Invoices", ...profitCols];
      const key = (x: Fact) => (by === "month" ? day(x.invoice.created_at).slice(0, 7) : day(x.invoice.created_at));
      rows = [...group(f, key)].map(([k, g]) => [k, new Set(g.map((x) => x.invoice.id)).size, ...agg(g)]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    }
    const all = agg(f);
    return { period: r, by, columns, rows, totals: { sales: all[0], cost: all[1], profit: all[2], margin: all[3], invoices: new Set(f.map((x) => x.invoice.id)).size } };
  },

  async expenses(input: { from?: string; to?: string; category?: string } = {}) {
    await delay(); access();
    const db = adb(), r = range(input);
    const rows = db.acc_expenses.filter((e) => inR(r, e.date) && (!input.category || e.category === input.category)).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
    return { period: r, rows: structuredClone(rows), total: sum(rows.map((e) => e.amount)), categories: [...EXPENSE_CATEGORIES], pay_via: PAY_VIA };
  },
  async saveExpense(input: { id?: string; date: string; category: string; amount: number; paid_via: string; payee?: string; note?: string }) {
    await delay(); const u = access();
    const amount = Number(input.amount);
    if (!Number.isFinite(amount) || amount <= 0) throw new ApiError("invalid", "Enter an amount more than 0.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date ?? "")) throw new ApiError("invalid", "Choose the date.");
    if (!input.category?.trim()) throw new ApiError("invalid", "Choose a category.");
    if (input.category === "Salary") throw new ApiError("invalid", "Salary is recorded from Salary sheet > Mark as paid.");
    adb();
    return transaction((d) => {
      const db = d as ADB;
      const base = { date: input.date, category: input.category.trim(), amount: round2(amount), paid_via: PAY_VIA.includes(input.paid_via) ? input.paid_via : "Cash", ...(input.payee?.trim() ? { payee: input.payee.trim() } : {}), ...(input.note?.trim() ? { note: input.note.trim().slice(0, 300) } : {}) };
      if (input.id) {
        const e = db.acc_expenses.find((x) => x.id === input.id);
        if (!e) throw new ApiError("not_found", "Expense not found.");
        if (e.payroll_month) throw new ApiError("invalid", "This expense comes from a salary sheet and cannot be edited here.");
        for (const k of ["payee", "note"] as const) delete e[k];
        Object.assign(e, base);
        return structuredClone(e);
      }
      const e: Expense = { id: uid("exp"), ...base, by_name: u.full_name, created_at: new Date().toISOString() };
      db.acc_expenses.push(e);
      return structuredClone(e);
    });
  },
  async deleteExpense(input: { id: string }) {
    await delay(); access(); adb();
    return transaction((d) => {
      const db = d as ADB;
      const e = db.acc_expenses.find((x) => x.id === input.id);
      if (!e) throw new ApiError("not_found", "Expense not found.");
      if (e.payroll_month) throw new ApiError("invalid", "This expense comes from a salary sheet. Reopen is not possible after payment.");
      db.acc_expenses = db.acc_expenses.filter((x) => x.id !== input.id);
      return { ok: true as const };
    });
  },

  /** Every taka in and out: customer payments, supplier payments, expenses (salary included) and cash refunds. */
  async cashbook(input: { from?: string; to?: string } = {}) {
    await delay(); access();
    const db = adb(), r = range(input);
    type Line = { date: string; at: string; type: "in" | "out"; label: string; method: string; amount: number };
    const lines: Line[] = [];
    for (const p of db.sale_payments) if (inR(r, p.at)) { const inv = db.sales_invoices.find((i) => i.id === p.invoice_id); lines.push({ date: day(p.at), at: p.at, type: "in", label: `Payment ${inv?.number ?? ""} ${inv ? custName(db, inv.customer_id) : ""}`.trim(), method: p.method, amount: p.amount }); }
    for (const p of db.supplier_payments ?? []) if (inR(r, p.paid_at)) lines.push({ date: day(p.paid_at), at: p.paid_at, type: "out", label: `Supplier ${db.suppliers.find((s) => s.id === p.supplier_id)?.name ?? ""}`.trim(), method: p.method, amount: p.amount });
    for (const e of db.acc_expenses) if (inR(r, e.date)) lines.push({ date: e.date, at: e.created_at, type: "out", label: `${e.category}${e.payee ? ` · ${e.payee}` : ""}${e.note ? ` · ${e.note}` : ""}`, method: e.paid_via, amount: e.amount });
    for (const d of db.sale_docs) if (d.kind === "credit_note" && d.outcome === "Refund" && inR(r, d.at)) lines.push({ date: day(d.at), at: d.at, type: "out", label: `Refund ${d.number}`, method: "Cash", amount: d.amount ?? 0 });
    lines.sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
    const money_in = sum(lines.filter((l) => l.type === "in").map((l) => l.amount)), money_out = sum(lines.filter((l) => l.type === "out").map((l) => l.amount));
    return { period: r, rows: lines.map(({ at: _at, ...l }) => l), money_in, money_out, net: round2(money_in - money_out) };
  },

  /** Who owes us and whom we owe. */
  async dues() {
    await delay(); access();
    const db = adb();
    const open = db.sales_invoices.map((i) => ({ i, bal: balanceOf(db, i) })).filter((x) => x.bal > 0);
    const customers = [...group(open, (x) => x.i.customer_id)].map(([id, rows]) => ({ name: custName(db, id), invoices: rows.length, due: sum(rows.map((x) => x.bal)), oldest: rows.map((x) => day(x.i.created_at)).sort()[0] ?? "" })).sort((a, b) => b.due - a.due);
    const pos = await purchases.list({}) as Array<{ supplier: string; number: string; outstanding: number; status: string; due_date?: string }>;
    const suppliers = [...group(pos.filter((p) => p.outstanding > 0 && p.status !== "Cancelled"), (p) => p.supplier)].map(([name, rows]) => ({ name, bills: rows.length, due: sum(rows.map((p) => p.outstanding)), next_due: rows.map((p) => p.due_date ?? "").filter(Boolean).sort()[0] ?? "" })).sort((a, b) => b.due - a.due);
    return { customers, suppliers, receivable: sum(customers.map((c) => c.due)), payable: sum(suppliers.map((s) => s.due)), aging: agingSummary(open.map((x) => ({ date: x.i.created_at, balance: x.bal }))) };
  },
};
