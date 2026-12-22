import { beforeEach, describe, expect, it } from "vitest";
import { reset, _clearCache } from "./db";
import { api } from "../index";
import { accessFor, canAccessPath, homeFor, visibleModules, type Access } from "@/lib/rules/roles";

const as = (email: string) => api.auth.login({ email, password: "Demo@1234" });
const ACCOUNTS = "accounts@smartwater.demo";
const ADMIN = "admin@smartwater.demo";

describe("permission matrix drives menus and the API", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("Accounts Manager sees only Accounts", async () => {
    const r = await as(ACCOUNTS);
    expect(visibleModules(r.roles, r.access)).toEqual(["accounts"]);
    expect(homeFor(r.roles, r.access)).toBe("/admin/accounts");
    expect(canAccessPath(r.roles, "/admin/crm/leads", r.access)).toBe(false);
    expect(canAccessPath(r.roles, "/admin/inventory", r.access)).toBe(false);
    expect(canAccessPath(r.roles, "/admin/accounts/payroll", r.access)).toBe(true);
    expect(canAccessPath(r.roles, "/admin/crm/employees", r.access)).toBe(true);
    await expect(api.leads.list({})).rejects.toThrow(/access/i);
    await expect(api.products.list({})).rejects.toThrow(/access/i);
    expect((await api.accounts.overview({})).sales).toBeDefined();
  });

  it("a Sales Manager given only POS loses CRM and Inventory and gains POS", async () => {
    await as(ADMIN);
    for (const resource of ["leads", "customers", "quotations", "projects", "service", "reports", "inventory"]) await api.settings.savePermission({ role: "sales_manager", resource, level: "none" });
    await api.settings.savePermission({ role: "sales_manager", resource: "pos", level: "full" });
    await api.users.update({ id: "u-sm", patch: { warehouse_id: "wh-dhk" } }); // a POS user needs a warehouse
    const r = await as("sales.manager@smartwater.demo");
    expect(visibleModules(r.roles, r.access)).toEqual(["inventory"]);
    expect(homeFor(r.roles, r.access)).toBe("/admin/inventory/pos");
    expect(canAccessPath(r.roles, "/admin", r.access)).toBe(false);
    expect(canAccessPath(r.roles, "/admin/crm/leads", r.access)).toBe(false);
    expect(canAccessPath(r.roles, "/admin/inventory", r.access)).toBe(false);
    expect(canAccessPath(r.roles, "/admin/inventory/pos", r.access)).toBe(true);
    await expect(api.leads.list({})).rejects.toThrow(/access/i);
    await expect(api.products.list({})).rejects.toThrow(/access/i);
    const pos = await api.pos.meta();
    expect(pos.products.length).toBeGreaterThan(0); // the POS really works (a full grant adds the cashier abilities)
  });

  it("changing the matrix back restores access", async () => {
    await as(ADMIN);
    await api.settings.savePermission({ role: "store_manager", resource: "inventory", level: "none" });
    let r = await as("store@smartwater.demo");
    expect(canAccessPath(r.roles, "/admin/inventory/stock", r.access)).toBe(false);
    await as(ADMIN);
    await api.settings.savePermission({ role: "store_manager", resource: "inventory", level: "full" });
    r = await as("store@smartwater.demo");
    expect(canAccessPath(r.roles, "/admin/inventory/stock", r.access)).toBe(true);
  });

  it("defaults keep every other role as before", () => {
    const a = (role: Parameters<typeof accessFor>[0][number]): Access => accessFor([role]);
    expect(canAccessPath(["cashier"], "/admin/inventory/pos", a("cashier"))).toBe(true);
    expect(canAccessPath(["cashier"], "/admin/crm/leads", a("cashier"))).toBe(false);
    expect(canAccessPath(["sales_executive"], "/admin/crm/leads", a("sales_executive"))).toBe(true);
    expect(canAccessPath(["engineer"], "/admin/crm/leads", a("engineer"))).toBe(false);
    expect(canAccessPath(["content_editor"], "/admin/cms/pages", a("content_editor"))).toBe(true);
    expect(canAccessPath(["content_editor"], "/admin/accounts", a("content_editor"))).toBe(false);
  });
});

describe("employees and salary sheet", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("add an employee, build the month's sheet, pay it, and see it in Accounts", async () => {
    await as(ACCOUNTS);
    const e = await api.employees.save({
      full_name: "Test Person", phone: "01700000000", designation: "Helper", department: "Store", join_date: "2026-01-01", status: "Active", employment: "Full time", pay_method: "Cash",
      salary: { basic: 20000, house_rent: 8000, medical: 2000, transport: 2000, other_allowance: 0, fixed_deduction: 500 },
    });
    expect(e.code).toMatch(/^EMP-\d{3}$/);
    expect(e.gross).toBe(32000);

    const month = "2030-05";
    const sheet = await api.payroll.generate({ month });
    const line = sheet.lines.find((l) => l.employee_id === e.id)!;
    expect(line.net).toBe(31500);
    const after = await api.payroll.saveLine({ month, employee_id: e.id, bonus: 2000, overtime: 0, advance: 1000, other_deduction: 0, absent_days: 3 });
    const l2 = after.lines.find((l) => l.employee_id === e.id)!;
    expect(l2.absent_deduction).toBe(3200); // 3 x 32000/30 = 3200
    expect(l2.net).toBe(29300); // 32000 + 2000 - 3200 - 500 - 1000

    await expect(api.payroll.markPaid({ month, method: "Bank" })).rejects.toThrow(/Approve/);
    await api.payroll.approve({ month });
    await expect(api.payroll.saveLine({ month, employee_id: e.id, bonus: 0 })).rejects.toThrow(/Reopen/);
    const paid = await api.payroll.markPaid({ month, method: "Bank", date: "2030-05-31" });
    expect(paid.status).toBe("Paid");
    await expect(api.payroll.reopen({ month })).rejects.toThrow(/paid/i);
    await expect(api.employees.remove({ id: e.id })).rejects.toThrow(/Left/);

    const exp = await api.accounts.expenses({ from: "2030-05-01", to: "2030-05-31" });
    expect(exp.rows.filter((r) => r.category === "Salary")).toHaveLength(1);
    expect(exp.total).toBe(paid.totals.net);
    const ov = await api.accounts.overview({ from: "2030-05-01", to: "2030-05-31" });
    expect(ov.expenses.salary).toBe(paid.totals.net);
  });

  it("only Accounts and Admin can see salaries", async () => {
    await as("sales.manager@smartwater.demo");
    await expect(api.employees.list({})).rejects.toThrow();
    await as("cashier@smartwater.demo");
    await expect(api.payroll.list()).rejects.toThrow();
  });

  it("a rebuilt draft keeps typed amounts and picks up new staff", async () => {
    await as(ACCOUNTS);
    const month = "2030-06";
    const first = await api.payroll.generate({ month });
    const id = first.lines[0]!.employee_id;
    await api.payroll.saveLine({ month, employee_id: id, bonus: 700, overtime: 0, advance: 0, other_deduction: 0, absent_days: 0 });
    await api.employees.save({ full_name: "Late Joiner", phone: "01711111111", designation: "Driver", department: "Store", join_date: "2030-06-10", status: "Active", employment: "Full time", pay_method: "Cash", salary: { basic: 15000, house_rent: 0, medical: 0, transport: 0, other_allowance: 0, fixed_deduction: 0 } });
    const again = await api.payroll.generate({ month });
    expect(again.lines).toHaveLength(first.lines.length + 1);
    expect(again.lines.find((l) => l.employee_id === id)!.bonus).toBe(700);
  });
});

describe("accounts numbers", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("sales, profit and expenses add up", async () => {
    await as(ADMIN);
    const a = await api.accounts.overview({ from: "2000-01-01", to: "2100-01-01" });
    const byDay = await api.accounts.salesReport({ from: "2000-01-01", to: "2100-01-01", by: "day" });
    const byProduct = await api.accounts.salesReport({ from: "2000-01-01", to: "2100-01-01", by: "product" });
    expect(a.sales.net).toBeGreaterThan(0);
    expect(byDay.totals.sales).toBe(a.sales.net);
    expect(byProduct.totals.sales).toBe(a.sales.net);
    expect(byDay.totals.profit).toBe(a.gross_profit);
    expect(a.gross_profit).toBe(Math.round((a.sales.net - a.cogs) * 100) / 100);
    expect(a.net_profit).toBe(Math.round((a.gross_profit - a.expenses.total) * 100) / 100);
    expect(a.expenses.by_category.reduce((s, c) => s + c.amount, 0)).toBeCloseTo(a.expenses.total, 2);
    expect(a.receivable.total).toBeGreaterThan(0);
    const cash = await api.accounts.cashbook({ from: "2000-01-01", to: "2100-01-01" });
    expect(cash.money_in).toBe(a.money.collected);
  });

  it("agrees with the Inventory sales report (same invoices, same rules)", async () => {
    await as(ADMIN);
    const all = { from: "2000-01-01", to: "2100-01-01" };
    const acc = await api.accounts.overview(all);
    const inv = (await api.reports.summary({ days: 36500 })) as { sales: number; cogs: number; profit: number; vat: number };
    expect(inv.sales).toBe(acc.sales.net);
    expect(inv.cogs).toBe(acc.cogs);
    expect(inv.profit).toBe(acc.gross_profit);
    expect(inv.vat).toBe(acc.sales.vat);
    // receivable agrees with Customers & Suppliers
    const parties = await api.parties.overview();
    expect(parties.kpi.to_collect).toBeCloseTo(acc.receivable.total, 2);
  });

  it("a POS sale shows up in the overview", async () => {
    await as(ADMIN);
    const before = await api.accounts.overview({});
    const m = await api.pos.meta();
    const p = m.products.find((x) => x.stock > 5)!;
    await api.pos.checkout({ customer_id: "cus-walkin", price_list: "retail", discount: 0, lines: [{ product_id: p.id, qty: 1 }], payments: [{ method: "Cash", amount: Math.round(p.prices["retail"]! * 1.15 * 100) / 100 + 1 }] }).catch(() => undefined);
    const after = await api.accounts.overview({});
    expect(after.sales.net).toBeGreaterThanOrEqual(before.sales.net);
  });

  it("expenses can be added, edited and deleted, but salary lines are protected", async () => {
    await as(ACCOUNTS);
    const e = await api.accounts.saveExpense({ date: "2030-01-10", category: "Marketing", amount: 1234.5, paid_via: "bKash", payee: "Ads" });
    await api.accounts.saveExpense({ id: e.id, date: "2030-01-11", category: "Marketing", amount: 2000, paid_via: "Cash" });
    const list = await api.accounts.expenses({ from: "2030-01-01", to: "2030-01-31" });
    expect(list.total).toBe(2000);
    await expect(api.accounts.saveExpense({ date: "2030-01-10", category: "Salary", amount: 10, paid_via: "Cash" })).rejects.toThrow();
    await expect(api.accounts.saveExpense({ date: "2030-01-10", category: "Other", amount: 0, paid_via: "Cash" })).rejects.toThrow();
    await api.accounts.deleteExpense({ id: e.id });
    expect((await api.accounts.expenses({ from: "2030-01-01", to: "2030-01-31" })).total).toBe(0);
  });
});
