import { beforeEach, describe, expect, it } from "vitest";
import { reset, _clearCache } from "./db";
import { api } from "../index";
import { commissionAmount, percentError, totalPercentError } from "@/lib/rules/commission";
import { monthKey } from "@/lib/rules/payroll";

const as = (email: string) => api.auth.login({ email, password: "Demo@1234" });
const ADMIN = "admin@smartwater.demo", SM = "sales.manager@smartwater.demo", ACC = "accounts@smartwater.demo";

describe("commission rules", () => {
  it("amount, percent and total checks", () => {
    expect(commissionAmount(2_600_000, 2)).toBe(52000);
    expect(commissionAmount(0, 5)).toBe(0);
    expect(percentError(0)).toBeTruthy();
    expect(percentError(101)).toBeTruthy();
    expect(percentError(2.5)).toBeNull();
    expect(totalPercentError([60, 41])).toBeTruthy();
    expect(totalPercentError([60, 40])).toBeNull();
  });
});

describe("project commission to salary sheet", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("admin sets %, completion makes it payable, salary sheet adds it, paying marks it paid once", async () => {
    await as(ADMIN);
    await api.employees.list();
    const meta = await api.projects.list();
    const emp = meta.employees!.find((e) => e.name.startsWith("Nusrat"))!;
    const cust = meta.customers[0]!;
    const created = await api.projects.create({ customer_id: cust.id, title: "Commission test plant", value: 1_000_000, commissions: [{ employee_id: emp.id, percent: 3 }] });
    let p = await api.projects.get({ id: created.id });
    expect(p.commissions![0]!.amount).toBe(30000);
    expect(p.commissions![0]!.state).toBe("Waiting for project to finish");
    await expect(api.projects.setCommissions({ id: created.id, commissions: [{ employee_id: emp.id, percent: 60 }, { employee_id: meta.employees![0]!.id === emp.id ? meta.employees![1]!.id : meta.employees![0]!.id, percent: 50 }] })).rejects.toThrow(/100/);

    // complete the project (walk every stage)
    for (let i = 0; i < 12; i++) { const r = await api.projects.advance({ id: created.id }); if (r.completed) break; }
    p = await api.projects.get({ id: created.id });
    expect(p.status).toBe("Completed");
    expect(p.commissions![0]!.state).toBe("Ready for salary sheet");

    const month = monthKey();
    const sheet = await api.payroll.generate({ month });
    const line = sheet.lines.find((l) => l.employee_id === emp.id)!;
    expect(line.commission_items!.some((c) => c.project_id === created.id && c.amount === 30000)).toBe(true);
    expect(line.commission).toBeGreaterThanOrEqual(30000);
    const before = line.net;
    // skip then add back
    const key = line.commission_items!.find((c) => c.project_id === created.id)!.key;
    const skipped = await api.payroll.commissionToggle({ month, key, include: false });
    expect(skipped.lines.find((l) => l.employee_id === emp.id)!.net).toBe(before - 30000);
    const back = await api.payroll.commissionToggle({ month, key, include: true });
    expect(back.lines.find((l) => l.employee_id === emp.id)!.net).toBe(before);
    expect(back.totals.commission).toBeGreaterThanOrEqual(30000);

    await api.payroll.approve({ month });
    await expect(api.payroll.commissionToggle({ month, key, include: false })).rejects.toThrow(/Reopen/);
    await api.payroll.markPaid({ month, method: "Bank" });
    p = await api.projects.get({ id: created.id });
    expect(p.commissions![0]!.state).toBe(`Paid in ${month}`);
    await expect(api.projects.setCommissions({ id: created.id, commissions: [] })).rejects.toThrow(/paid/);

    // next month's sheet does not repeat it
    const [y, m] = month.split("-").map(Number) as [number, number];
    const next = monthKey(new Date(y, m, 1));
    const s2 = await api.payroll.generate({ month: next });
    expect(s2.lines.every((l) => !l.commission_items?.some((c) => c.project_id === created.id))).toBe(true);
  });

  it("only admin sets commission; accounts can see it; sales manager cannot", async () => {
    await as(SM);
    await expect(api.projects.setCommissions({ id: "prj-0024", commissions: [] })).rejects.toThrow();
    const list = await api.projects.list();
    expect(list.employees).toBeUndefined();
    const p = await api.projects.get({ id: "prj-0024" });
    expect(p.commissions).toBeUndefined();
    await as(ACC);
    await expect(api.projects.setCommissions({ id: "prj-0024", commissions: [] })).rejects.toThrow();
  });

  it("demo completed project carries demo commission", async () => {
    await as(ADMIN);
    const p = await api.projects.get({ id: "prj-0024" });
    expect(p.commissions!.length).toBe(2);
    expect(p.commissions![0]!.state).toBe("Ready for salary sheet");
  });
});
