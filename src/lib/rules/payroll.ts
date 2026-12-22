// Pure salary rules. The server and the browser demo use the same functions.
import { round2 } from "./money";

export interface SalaryStructure {
  basic: number;
  house_rent: number;
  medical: number;
  transport: number;
  other_allowance: number;
  /** Fixed monthly deduction (provident fund, tax, loan instalment...). */
  fixed_deduction: number;
}

export interface MonthlyAdjust {
  bonus: number;
  overtime: number;
  /** Salary advance taken earlier, taken back this month. */
  advance: number;
  other_deduction: number;
  absent_days: number;
  /** Project commission added this month (from completed projects). */
  commission: number;
}

export const EMPTY_SALARY: SalaryStructure = { basic: 0, house_rent: 0, medical: 0, transport: 0, other_allowance: 0, fixed_deduction: 0 };
export const EMPTY_ADJUST: MonthlyAdjust = { bonus: 0, overtime: 0, advance: 0, other_deduction: 0, absent_days: 0, commission: 0 };

const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Monthly gross = basic + all allowances. */
export function grossSalary(s: Partial<SalaryStructure>): number {
  return round2(n(s.basic) + n(s.house_rent) + n(s.medical) + n(s.transport) + n(s.other_allowance));
}

/** Pay for one day: gross / 30 (the usual month basis, whatever the calendar month length). */
export function dayRate(gross: number): number {
  return round2(gross / 30);
}

export interface LineTotals { gross: number; earnings: number; absent_deduction: number; deductions: number; net: number }

export function lineTotals(s: Partial<SalaryStructure>, a: Partial<MonthlyAdjust>): LineTotals {
  const gross = grossSalary(s);
  const absentDays = Math.min(30, Math.max(0, n(a.absent_days)));
  const absent_deduction = round2((gross * absentDays) / 30);
  const earnings = round2(gross + n(a.bonus) + n(a.overtime) + n(a.commission));
  const deductions = round2(absent_deduction + n(s.fixed_deduction) + n(a.advance) + n(a.other_deduction));
  return { gross, earnings, absent_deduction, deductions, net: Math.max(0, round2(earnings - deductions)) };
}

export function sheetTotals(lines: ReadonlyArray<{ net: number; gross: number; deductions: number; bonus: number; overtime: number; commission?: number | undefined }>) {
  return {
    employees: lines.length,
    gross: round2(lines.reduce((a, l) => a + l.gross, 0)),
    bonus_overtime: round2(lines.reduce((a, l) => a + l.bonus + l.overtime, 0)),
    commission: round2(lines.reduce((a, l) => a + (l.commission ?? 0), 0)),
    deductions: round2(lines.reduce((a, l) => a + l.deductions, 0)),
    net: round2(lines.reduce((a, l) => a + l.net, 0)),
  };
}

/** "2026-11" -> true */
export const isMonthKey = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

export function monthKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(m: string): string {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return new Date(y, mo - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** Last day of the month as YYYY-MM-DD. */
export function monthEnd(m: string): string {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return `${m}-${String(new Date(y, mo, 0).getDate()).padStart(2, "0")}`;
}

/** An employee is on a month's sheet if they joined on or before its last day and had not left before its first day. */
export function onSheet(e: { join_date?: string | undefined; left_date?: string | undefined; status: string }, m: string): boolean {
  if (e.join_date && e.join_date > monthEnd(m)) return false;
  if (e.left_date && e.left_date < `${m}-01`) return false;
  if (e.status === "Left" && !e.left_date) return false;
  return true;
}
