import { describe, it, expect, beforeEach } from "vitest";
import { reset, _clearCache } from "./db";
import { auth } from "./auth";
import { pos, sales } from "./sales";
import { api } from "../index";
import { phoneKey, daysToDue, dueDateOrDefault } from "@/lib/rules/pos";
import { monthKey } from "@/lib/rules/payroll";

const as = (email: string) => auth.login({ email, password: "Demo@1234" });
const ADMIN = "admin@smartwater.demo", CASH = "cashier@smartwater.demo";

describe("rules", () => {
  it("phone key and due dates", () => {
    expect(phoneKey("+880 1711-223344")).toBe(phoneKey("01711223344"));
    expect(phoneKey("123")).toBe("");
    expect(daysToDue("2026-12-04", new Date(2026, 11, 1))).toBe(3);
    expect(daysToDue("2026-11-29", new Date(2026, 11, 1))).toBe(-2);
    expect(dueDateOrDefault(undefined, 7, new Date("2026-12-01T00:00:00Z"))).toBe("2026-12-08");
  });
});

async function bill(opts: { customer_id: string; paid: number; vat_rate?: number; due_date?: string }) {
  const m = await pos.meta();
  const p = m.products.find((x) => x.stock > 5)!;
  return pos.checkout({ customer_id: opts.customer_id, price_list: "retail", discount: 0, lines: [{ product_id: p.id, qty: 1 }], payments: opts.paid ? [{ method: "Cash", amount: opts.paid }] : [], ...(opts.vat_rate !== undefined ? { vat_rate: opts.vat_rate } : {}), ...(opts.due_date ? { due_date: opts.due_date } : {}) });
}

describe("POS: duplicate mobile, VAT, due", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("same mobile twice returns the existing customer and notifies", async () => {
    await as(CASH);
    const a = await pos.quickCustomer({ name: "Rahim Traders", phone: "01711-223344" });
    expect(a.duplicate).toBe(false);
    const b = await pos.quickCustomer({ name: "Another Name", phone: "+8801711223344" });
    expect(b.duplicate).toBe(true);
    expect(b.id).toBe(a.id);
    const m = await pos.meta();
    expect(m.customers.filter((c) => c.phone && phoneKey(c.phone) === phoneKey("01711223344")).length).toBe(1);
  });

  it("only admin or manager can change VAT; cashier cannot", async () => {
    await as(CASH);
    expect((await pos.meta()).can_set_vat).toBe(false);
    await expect(bill({ customer_id: "cus-walkin", paid: 100000, vat_rate: 5 })).rejects.toThrow(/VAT/);
    await as(ADMIN);
    expect((await pos.meta()).can_set_vat).toBe(true);
    const r = await bill({ customer_id: "cus-walkin", paid: 0 }).catch(() => null);
    expect(r).toBeNull(); // walk-in must pay in full
    const m = await pos.meta();
    const p = m.products.find((x) => x.stock > 5)!;
    const price = p.prices["retail"]!;
    const ok = await pos.checkout({ customer_id: "cus-walkin", price_list: "retail", discount: 0, vat_rate: 0, lines: [{ product_id: p.id, qty: 1 }], payments: [{ method: "Cash", amount: price }] });
    const v = await sales.get({ id: ok.id });
    expect(v.vat_rate).toBe(0);
    expect(v.vat).toBe(0);
    expect(v.total).toBe(price);
  });

  it("due sale appears in customer dues; part payment keeps the rest; reminder 3 days before", async () => {
    await as(ADMIN);
    const soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const r = await bill({ customer_id: "cus-apex", paid: 0, due_date: soon });
    const list = await api.dues.list();
    const row = list.rows.find((x) => x.customer_id === "cus-apex")!;
    const inv = row.invoices.find((i) => i.id === r.id)!;
    expect(inv.due_date).toBe(soon);
    expect(inv.days).toBe(2);
    const n1 = await api.dues.remind();
    expect(n1.created).toBeGreaterThan(0);
    expect((await api.dues.remind()).created).toBe(0); // once per due date
    const next = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const rec = await api.dues.receive({ invoice_id: r.id, method: "bKash", amount: 100, next_due_date: next });
    expect(rec.balance).toBeGreaterThan(0);
    expect(rec.due_date).toBe(next);
    const after = (await api.dues.list()).rows.find((x) => x.customer_id === "cus-apex")!.invoices.find((i) => i.id === r.id)!;
    expect(after.paid).toBe(100);
    expect(after.days).toBe(10);
    await expect(api.dues.receive({ invoice_id: r.id, method: "Cash", amount: 1e9 })).rejects.toThrow(/Only/);
    await api.dues.receive({ invoice_id: r.id, method: "Cash", amount: rec.balance });
    expect((await api.dues.list()).rows.find((x) => x.customer_id === "cus-apex")?.invoices.some((i) => i.id === r.id)).toBeFalsy();
  });
});

describe("returns", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });
  it("returning one product of several restores that stock and updates the invoice", async () => {
    await as(ADMIN);
    const m = await pos.meta();
    const [a, b] = m.products.filter((x) => x.stock > 5);
    const r = await pos.checkout({ customer_id: "cus-walkin", price_list: "retail", discount: 0, lines: [{ product_id: a!.id, qty: 3 }, { product_id: b!.id, qty: 2 }], payments: [{ method: "Cash", amount: a!.prices["retail"]! * 3 * 1.5 + b!.prices["retail"]! * 2 * 1.5 }] }).catch(() => null);
    const ok = r ?? await pos.checkout({ customer_id: "cus-apex", price_list: "retail", discount: 0, lines: [{ product_id: a!.id, qty: 3 }, { product_id: b!.id, qty: 2 }], payments: [] });
    const mid = await pos.meta();
    const stockA = mid.products.find((x) => x.id === a!.id)!.stock;
    await sales.createReturn({ invoice_id: ok.id, outcome: "Credit note", lines: [{ product_id: a!.id, qty: 1 }] });
    const end = await pos.meta();
    expect(end.products.find((x) => x.id === a!.id)!.stock).toBe(stockA + 1);
    expect(end.products.find((x) => x.id === b!.id)!.stock).toBe(mid.products.find((x) => x.id === b!.id)!.stock);
    const v = await sales.get({ id: ok.id });
    expect(v.lines.find((l) => l.product_id === a!.id)!.returned_qty).toBe(1);
    expect(v.lines.find((l) => l.product_id === b!.id)!.returned_qty).toBe(0);
    await expect(sales.createReturn({ invoice_id: ok.id, lines: [{ product_id: a!.id, qty: 5 }] })).rejects.toThrow(/at most/);
  });
});

describe("project payments, costing commission, employee docs and advances", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("part payments by Bank/bKash fill the payment steps in order", async () => {
    await as(ADMIN);
    await api.employees.list();
    const meta = await api.projects.list();
    const c = await api.projects.create({ customer_id: meta.customers[0]!.id, title: "Pay test", value: 100000 });
    let p = await api.projects.get({ id: c.id });
    const first = p.milestones[0]!;
    await api.projects.receivePayment({ id: c.id, amount: 20000, method: "Bank transfer", reference: "TT-1" });
    p = await api.projects.get({ id: c.id });
    expect(p.milestones[0]!.paid).toBe(20000);
    expect(p.milestones[0]!.status).not.toBe("Received");
    await api.projects.receivePayment({ id: c.id, amount: first.amount - 20000, method: "bKash", reference: "TX9" });
    p = await api.projects.get({ id: c.id });
    expect(p.milestones[0]!.status).toBe("Received");
    expect(p.payments.length).toBe(2);
    expect(p.received_total).toBe(first.amount);
    await expect(api.projects.receivePayment({ id: c.id, amount: 5, method: "Cheque-ish" })).rejects.toThrow(/Cash/);
    await expect(api.projects.receivePayment({ id: c.id, amount: 1e9, method: "Cash" })).rejects.toThrow(/Only/);
  });

  it("commission is a percent of profit after costs", async () => {
    await as(ADMIN);
    await api.employees.list();
    const meta = await api.projects.list();
    const emp = meta.employees!.find((e) => e.name.startsWith("Nusrat"))!;
    const c = await api.projects.create({ customer_id: meta.customers[0]!.id, title: "Profit test", value: 1_000_000, commissions: [{ employee_id: emp.id, percent: 10 }] });
    await api.projects.addCost({ id: c.id, label: "Transport", amount: 200000 });
    let p = await api.projects.get({ id: c.id });
    expect(p.costing!.profit).toBe(800000);
    expect(p.commissions![0]!.amount).toBe(80000);
    await expect(api.projects.addCost({ id: c.id, label: "", amount: 5 })).rejects.toThrow();
    for (let i = 0; i < 12; i++) { const r = await api.projects.advance({ id: c.id }); if (r.completed) break; }
    const month = monthKey();
    const sheet = await api.payroll.generate({ month });
    const line = sheet.lines.find((l) => l.employee_id === emp.id)!;
    const item = line.commission_items!.find((i) => i.project_id === c.id)!;
    expect(item.base).toBe(800000);
    expect(item.amount).toBe(80000);
    p = await api.projects.get({ id: c.id });
    await api.projects.removeCost({ id: c.id, cost_id: p.costing!.costs[0]!.id });
    expect((await api.projects.get({ id: c.id })).costing!.profit).toBe(1_000_000);
    await as("accounts@smartwater.demo");
    await expect(api.projects.setCommissions({ id: c.id, commissions: [] })).rejects.toThrow();
  });

  it("employee documents are saved; advance is taken back on the salary sheet", async () => {
    await as(ADMIN);
    const list = await api.employees.list();
    const e = list[0]!;
    const saved = await api.employees.save({ ...e, docs: [{ id: "d1", kind: "CV", name: "cv.pdf", url: "/uploads/x.pdf", at: new Date().toISOString() }, { id: "d2", kind: "Photo", name: "me.jpg", url: "/uploads/y.jpg", at: new Date().toISOString() }] });
    expect(saved.docs!.map((d) => d.kind)).toEqual(["CV", "Photo"]);
    await api.advances.give({ employee_id: e.id, amount: 5000, method: "Cash", note: "Eid" });
    const month = monthKey();
    const sheet = await api.payroll.generate({ month });
    const line = sheet.lines.find((l) => l.employee_id === e.id)!;
    expect(line.advance).toBe(5000);
    expect(line.advance_balance).toBe(5000);
    // take back only part
    await api.payroll.saveLine({ month, employee_id: e.id, advance: 2000 });
    await api.payroll.approve({ month });
    await api.payroll.markPaid({ month, method: "Bank" });
    const adv = await api.advances.list();
    expect(adv.total_outstanding).toBe(3000);
    expect(adv.rows[0]!.repaid).toBe(2000);
    await expect(api.advances.remove({ id: adv.rows[0]!.id })).rejects.toThrow(/taken back/);
    await as(CASH);
    await expect(api.advances.list()).rejects.toThrow();
  });

  it("goods receiving keeps attached documents", async () => {
    await as("store@smartwater.demo");
    const rec = await api.procurement.receiving();
    const row = rec.rows.find((r) => !r.blocked)!;
    await api.purchases.receiveGoods({ id: row.id, warehouse_id: rec.warehouses[0]!.id, docs: [{ name: "challan.pdf", url: "/uploads/c.pdf" }], lines: [{ line_id: row.lines[0]!.line_id, qty: 1 }] });
    const after = await api.procurement.receiving();
    expect(after.grns[0]!.docs[0]!.name).toBe("challan.pdf");
  });
});
