import { describe, expect, it } from "vitest";
import { dayRate, grossSalary, isMonthKey, lineTotals, monthEnd, onSheet, sheetTotals } from "./payroll";

const salary = { basic: 30000, house_rent: 12000, medical: 3000, transport: 3000, other_allowance: 2000, fixed_deduction: 1000 };

describe("payroll rules", () => {
  it("gross = basic + allowances", () => expect(grossSalary(salary)).toBe(50000));
  it("day rate is gross / 30", () => expect(dayRate(50000)).toBe(1666.67));

  it("plain month: gross minus fixed deduction", () => {
    const t = lineTotals(salary, {});
    expect(t).toMatchObject({ gross: 50000, earnings: 50000, absent_deduction: 0, deductions: 1000, net: 49000 });
  });

  it("bonus, overtime, advance, other deduction and absent days", () => {
    const t = lineTotals(salary, { bonus: 5000, overtime: 2500, advance: 3000, other_deduction: 500, absent_days: 2 });
    expect(t.absent_deduction).toBe(3333.33);
    expect(t.earnings).toBe(57500);
    expect(t.deductions).toBe(7833.33); // 3333.33 + 1000 + 3000 + 500
    expect(t.net).toBe(49666.67);
  });

  it("never pays below zero and caps absent days at 30", () => {
    expect(lineTotals({ basic: 1000 }, { advance: 5000 }).net).toBe(0);
    expect(lineTotals({ basic: 3000 }, { absent_days: 99 }).absent_deduction).toBe(3000);
  });

  it("sheet totals add the lines", () => {
    const a = { ...lineTotals(salary, {}), bonus: 0, overtime: 0 };
    const b = { ...lineTotals(salary, { bonus: 1000 }), bonus: 1000, overtime: 0 };
    expect(sheetTotals([a, b])).toEqual({ employees: 2, gross: 100000, bonus_overtime: 1000, commission: 0, deductions: 2000, net: 99000 });
  });

  it("month helpers", () => {
    expect(isMonthKey("2026-11")).toBe(true);
    expect(isMonthKey("2026-13")).toBe(false);
    expect(monthEnd("2026-02")).toBe("2026-02-28");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
  });

  it("who is on a month's sheet", () => {
    expect(onSheet({ status: "Active", join_date: "2026-11-20" }, "2026-11")).toBe(true);
    expect(onSheet({ status: "Active", join_date: "2026-12-01" }, "2026-11")).toBe(false);
    expect(onSheet({ status: "Left", left_date: "2026-10-31" }, "2026-11")).toBe(false);
    expect(onSheet({ status: "Left", left_date: "2026-11-10" }, "2026-11")).toBe(true);
  });
});
