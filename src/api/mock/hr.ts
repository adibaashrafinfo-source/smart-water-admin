// api.employees.* and api.payroll.*: staff records with salary, and the monthly salary sheet.
// Paying a sheet writes one "Salary" expense, so Accounts shows salary cost without double entry.
import { transaction, load } from "./db";
import { ApiError, type AuditLog, type MockDBShape } from "./model";
import { delay, requireRoles, uid } from "./util";
import { round2 } from "@/lib/rules/money";
import { commissionAmount } from "@/lib/rules/commission";
import type { ProjectJob } from "./sales";
import { projectCosting } from "./project-cost";
import type { DB } from "./sales";
import { EMPTY_ADJUST, EMPTY_SALARY, grossSalary, isMonthKey, lineTotals, monthEnd, monthKey, onSheet, sheetTotals, type MonthlyAdjust, type SalaryStructure } from "@/lib/rules/payroll";

const ACCESS = ["admin", "accounts"] as const;
const access = () => requireRoles([...ACCESS]);

export type EmployeeStatus = "Active" | "On leave" | "Left";
export const PAY_METHODS_HR = ["Cash", "Bank", "bKash", "Nagad"] as const;

export const EMP_DOC_KINDS = ["CV", "Photo", "NID", "Certificate", "Other"] as const;
export interface EmpDoc { id: string; kind: (typeof EMP_DOC_KINDS)[number]; name: string; url: string; at: string }
export interface Advance { id: string; employee_id: string; amount: number; date: string; method: string; note?: string | undefined; repaid: number; by_name: string; expense_id?: string | undefined; created_at: string }
export interface Employee {
  docs?: EmpDoc[] | undefined;
  id: string; code: string; full_name: string; designation: string; department: string; branch_id?: string | undefined;
  phone: string; email?: string | undefined; address?: string | undefined; nid?: string | undefined; dob?: string | undefined; gender?: "Male" | "Female" | "Other" | undefined;
  join_date: string; left_date?: string | undefined; status: EmployeeStatus; employment: "Full time" | "Part time" | "Contract";
  emergency_name?: string | undefined; emergency_phone?: string | undefined;
  pay_method: (typeof PAY_METHODS_HR)[number]; bank_name?: string | undefined; bank_account?: string | undefined;
  user_id?: string | undefined; notes?: string | undefined;
  salary: SalaryStructure; created_at: string; updated_at: string; is_demo?: boolean | undefined;
}
export type EmployeeInput = Omit<Employee, "id" | "code" | "created_at" | "updated_at" | "is_demo"> & { id?: string | undefined };

export interface CommissionItem { key: string; project_id: string; number: string; name: string; percent: number; base: number; amount: number }
export interface PayLine extends MonthlyAdjust {
  advance_balance?: number | undefined;
  commission_items?: CommissionItem[] | undefined; commission_skipped?: CommissionItem[] | undefined;
  employee_id: string; code: string; name: string; designation: string; department: string; pay_method: string; bank_account?: string | undefined;
  salary: SalaryStructure; gross: number; absent_deduction: number; deductions: number; net: number; note?: string | undefined;
}
export interface PaySheet {
  id: string; month: string; status: "Draft" | "Approved" | "Paid"; lines: PayLine[]; created_at: string; created_by: string;
  approved_at?: string | undefined; approved_by?: string | undefined; paid_at?: string | undefined; paid_by?: string | undefined; pay_method?: string | undefined; paid_date?: string | undefined; expense_id?: string | undefined; skip_commissions?: string[] | undefined;
}

interface HrDB extends MockDBShape { projects?: ProjectJob[]; hr_employees: Employee[]; hr_payroll: PaySheet[]; hr_advances?: Advance[]; acc_expenses: { id: string; date: string; category: string; amount: number; paid_via: string; payee?: string; note?: string; payroll_month?: string; by_name: string; created_at: string; is_demo?: boolean }[]; hr_v?: number }

const audit = (db: MockDBShape, actor: { id: string; full_name: string }, action: string, summary: string, entity_id?: string) => {
  const row: AuditLog = { id: uid("al"), actor_id: actor.id, actor_name: actor.full_name, action, entity: "hr", summary, created_at: new Date().toISOString(), ...(entity_id ? { entity_id } : {}) };
  db.audit_log.unshift(row);
};

const sal = (basic: number, other = 0, fixed = 0): SalaryStructure => ({ basic, house_rent: Math.round(basic * 0.4), medical: Math.round(basic * 0.1), transport: Math.round(basic * 0.1), other_allowance: other, fixed_deduction: fixed });

/** Demo staff, expenses and last month's paid salary sheet. Created once, like every other mock module seeds itself. */
export function seedHr(db: HrDB) {
  if (db.hr_v === 1) return;
  db.hr_employees ??= []; db.hr_payroll ??= []; db.acc_expenses ??= [];
  const now = new Date(), t = now.toISOString();
  const people: Array<[string, string, string, string, string, number, number, string?]> = [
    ["Tanvir Ahmed", "Sales Manager", "Sales", "br-dhk", "01711-000101", 60000, 2000, "u-sm"],
    ["Rakib Hasan", "Sales Executive", "Sales", "br-ctg", "01711-000102", 32000, 0, "u-se"],
    ["Nusrat Jahan", "Service Engineer", "Projects", "br-dhk", "01711-000103", 45000, 1500, "u-eng"],
    ["Farhana Akter", "Accounts Manager", "Accounts", "br-dhk", "01711-000104", 55000, 2000, "u-acc"],
    ["Kamal Hossain", "Store Manager", "Store", "br-dhk", "01711-000105", 38000, 1000, "u-store"],
    ["Sumon Mia", "Cashier", "Sales", "br-dhk", "01711-000106", 22000, 0, "u-cash"],
    ["Mitu Rahman", "Content Editor", "Marketing", "br-dhk", "01711-000107", 28000, 0, "u-ed"],
    ["Abdul Karim", "Delivery Driver", "Store", "br-dhk", "01711-000108", 20000, 0],
    ["Rubel Mia", "Plant Technician", "Projects", "br-ctg", "01711-000109", 26000, 0],
  ];
  people.forEach(([name, designation, department, branch_id, phone, basic, fixed, user_id], i) => {
    const join = new Date(now.getFullYear() - 1 - (i % 3), (i * 2) % 12, 5 + i).toISOString().slice(0, 10);
    db.hr_employees.push({
      id: `emp-${i + 1}`, code: `EMP-${String(i + 1).padStart(3, "0")}`, full_name: name, designation, department, branch_id, phone, address: i % 2 ? "Chattogram" : "Dhaka",
      join_date: join, status: "Active", employment: "Full time", pay_method: i % 3 === 0 ? "Bank" : i % 3 === 1 ? "bKash" : "Cash",
      ...(i % 3 === 0 ? { bank_name: "Demo Bank", bank_account: `10${i}0000${i}2345` } : {}), ...(user_id ? { user_id } : {}),
      emergency_name: "Family member", emergency_phone: "01800-000000", nid: `[NID ${i + 1}]`, gender: i === 2 || i === 3 || i === 6 ? "Female" : "Male",
      salary: sal(basic, 0, fixed), created_at: t, updated_at: t, is_demo: true,
    });
  });
  // expenses for the last 3 months
  const cats: Array<[string, number, string]> = [["Office rent", 85000, "Landlord"], ["Electricity & water", 16000, "Utility"], ["Internet & phone", 6500, "ISP"], ["Transport & fuel", 24000, "Fuel station"], ["Marketing", 15000, "Facebook ads"], ["Office supplies", 7500, "Stationery"]];
  for (let m = 3; m >= 1; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    cats.forEach(([category, base, payee], i) => {
      const date = new Date(d.getFullYear(), d.getMonth(), 3 + i * 4).toISOString().slice(0, 10);
      db.acc_expenses.push({ id: `exp-demo-${m}-${i}`, date, category, amount: Math.round(base * (0.9 + ((m + i) % 4) * 0.05)), paid_via: i % 2 ? "bKash" : "Cash", payee, by_name: "Farhana Akter", created_at: t, is_demo: true });
    });
  }
  // this month so far
  cats.slice(0, 3).forEach(([category, base, payee], i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), 1 + i).toISOString().slice(0, 10);
    if (date <= now.toISOString().slice(0, 10)) db.acc_expenses.push({ id: `exp-demo-0-${i}`, date, category, amount: base, paid_via: "Cash", payee, by_name: "Farhana Akter", created_at: t, is_demo: true });
  });
  // last month's salary sheet, paid
  const prev = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const lines = db.hr_employees.map((e, i) => buildLine(e, { ...EMPTY_ADJUST, bonus: i === 0 ? 5000 : 0, absent_days: i === 7 ? 1 : 0, advance: i === 8 ? 2000 : 0 }));
  const net = sheetTotals(lines).net;
  const paidDate = monthEnd(prev);
  db.acc_expenses.push({ id: `exp-sal-${prev}`, date: paidDate, category: "Salary", amount: net, paid_via: "Bank", payee: "Staff", note: `Salary ${prev}`, payroll_month: prev, by_name: "Farhana Akter", created_at: t, is_demo: true });
  db.hr_payroll.push({ id: `pay-${prev}`, month: prev, status: "Paid", lines, created_at: t, created_by: "Farhana Akter", approved_at: t, approved_by: "Farhana Akter", paid_at: t, paid_by: "Farhana Akter", pay_method: "Bank", paid_date: paidDate, expense_id: `exp-sal-${prev}` });
  db.hr_v = 1;
}

export const completedMonth = (p: ProjectJob) => (p.completed_at ?? p.stage_dates?.["Handover"] ?? p.created_at ?? new Date().toISOString()).slice(0, 7);

/** Commissions this person has earned on finished projects and not yet been paid, split into counted and skipped for this sheet. */
function commissionFor(db: HrDB, empId: string, month: string, skip: string[] = []) {
  const items: CommissionItem[] = [], skipped: CommissionItem[] = [];
  for (const p of db.projects ?? []) {
    if (!p.completed || completedMonth(p) > month) continue;
    for (const c of p.commissions ?? []) {
      if (c.employee_id !== empId || c.paid_month) continue;
      const key = `${p.id}:${c.id}`;
      const base = projectCosting(db as unknown as DB, p).profit;
      const it: CommissionItem = { key, project_id: p.id, number: p.number, name: p.title ?? p.name, percent: c.percent, base, amount: commissionAmount(base, c.percent) };
      (skip.includes(key) ? skipped : items).push(it);
    }
  }
  return { items, skipped };
}

function buildLine(e: Employee, adj: Partial<MonthlyAdjust> & { note?: string | undefined }, comm: { items: CommissionItem[]; skipped: CommissionItem[] } = { items: [], skipped: [] }, advBal = 0): PayLine {
  const commission = round2(comm.items.reduce((a, i) => a + i.amount, 0));
  const a: MonthlyAdjust = { ...EMPTY_ADJUST, ...adj, commission };
  const t = lineTotals(e.salary, a);
  return {
    employee_id: e.id, code: e.code, name: e.full_name, designation: e.designation, department: e.department, pay_method: e.pay_method, ...(e.bank_account ? { bank_account: e.bank_account } : {}),
    salary: { ...EMPTY_SALARY, ...e.salary }, ...a, gross: t.gross, absent_deduction: t.absent_deduction, deductions: t.deductions, net: t.net, ...(adj.note ? { note: adj.note } : {}),
    ...(advBal > 0 ? { advance_balance: advBal } : {}), ...(comm.items.length ? { commission_items: comm.items } : {}), ...(comm.skipped.length ? { commission_skipped: comm.skipped } : {}),
  };
}

const ctx = <T>(fn: (db: HrDB) => T) => transaction((d) => { const db = d as HrDB; seedHr(db); return fn(db); });
const read = (): HrDB => { const db = load() as HrDB; if (db.hr_v !== 1) return ctx((d) => d); return db; };

const num = (v: unknown, label: string, max = 100_000_000) => {
  const x = Number(v ?? 0);
  if (!Number.isFinite(x) || x < 0 || x > max) throw new ApiError("invalid", `${label} must be a number from 0 up.`);
  return round2(x);
};

function cleanSalary(s: Partial<SalaryStructure> | undefined): SalaryStructure {
  return { basic: num(s?.basic, "Basic salary"), house_rent: num(s?.house_rent, "House rent"), medical: num(s?.medical, "Medical"), transport: num(s?.transport, "Transport"), other_allowance: num(s?.other_allowance, "Other allowance"), fixed_deduction: num(s?.fixed_deduction, "Fixed deduction") };
}

function cleanDocs(docs: EmpDoc[] | undefined): EmpDoc[] | undefined {
  if (!docs?.length) return undefined;
  return docs.slice(0, 30).map((d) => {
    if (!d.url || !d.name) throw new ApiError("invalid", "A document is missing its file.");
    return { id: d.id || uid("ed"), kind: (EMP_DOC_KINDS as readonly string[]).includes(d.kind) ? d.kind : "Other", name: String(d.name).slice(0, 160), url: String(d.url), at: d.at || new Date().toISOString() };
  });
}
const outstanding = (db: HrDB, empId: string) => round2((db.hr_advances ?? []).filter((a) => a.employee_id === empId).reduce((t, a) => t + a.amount - a.repaid, 0));

const view = (e: Employee) => ({ ...structuredClone(e), gross: grossSalary(e.salary) });

export const employees = {
  async list(input: { q?: string; status?: string } = {}) {
    await delay(); access();
    const q = input.q?.trim().toLowerCase();
    return read().hr_employees
      .filter((e) => (!input.status || e.status === input.status) && (!q || `${e.full_name} ${e.code} ${e.designation} ${e.department} ${e.phone}`.toLowerCase().includes(q)))
      .map(view);
  },
  async get(input: { id: string }) {
    await delay(); access();
    const e = read().hr_employees.find((x) => x.id === input.id);
    if (!e) throw new ApiError("not_found", "Employee not found.");
    return view(e);
  },
  async meta() {
    await delay(80, 150); access();
    const db = read();
    return {
      branches: db.branches.map((b) => ({ id: b.id, name: b.name })),
      users: db.users.map((u) => ({ id: u.id, name: u.full_name, email: u.email })),
      departments: [...new Set(["Sales", "Projects", "Accounts", "Store", "Marketing", "Admin", ...db.hr_employees.map((e) => e.department)])],
      designations: [...new Set(db.hr_employees.map((e) => e.designation))],
    };
  },
  async save(input: EmployeeInput) {
    await delay(); const u = access();
    const name = input.full_name?.trim();
    if (!name) throw new ApiError("invalid", "Enter the employee's name.");
    if (!input.phone?.trim()) throw new ApiError("invalid", "Enter a phone number.");
    if (!input.designation?.trim()) throw new ApiError("invalid", "Enter the job title.");
    if (!input.join_date) throw new ApiError("invalid", "Choose the joining date.");
    const salary = cleanSalary(input.salary);
    if (salary.basic <= 0) throw new ApiError("invalid", "Basic salary must be more than 0.");
    return ctx((db) => {
      const now = new Date().toISOString();
      const base = {
        full_name: name, designation: input.designation.trim(), department: input.department?.trim() || "General", branch_id: input.branch_id || undefined, phone: input.phone.trim(),
        email: input.email?.trim() || undefined, address: input.address?.trim() || undefined, nid: input.nid?.trim() || undefined, dob: input.dob || undefined, gender: input.gender || undefined,
        join_date: input.join_date, left_date: input.status === "Left" ? input.left_date || now.slice(0, 10) : undefined, status: input.status ?? "Active", employment: input.employment ?? "Full time",
        emergency_name: input.emergency_name?.trim() || undefined, emergency_phone: input.emergency_phone?.trim() || undefined,
        pay_method: input.pay_method ?? "Cash", bank_name: input.bank_name?.trim() || undefined, bank_account: input.bank_account?.trim() || undefined,
        user_id: input.user_id || undefined, notes: input.notes?.trim() || undefined, salary, docs: cleanDocs(input.docs),
      };
      const clean = Object.fromEntries(Object.entries(base).filter(([, v]) => v !== undefined)) as typeof base;
      if (input.id) {
        const e = db.hr_employees.find((x) => x.id === input.id);
        if (!e) throw new ApiError("not_found", "Employee not found.");
        for (const k of Object.keys(e) as (keyof Employee)[]) if (!["id", "code", "created_at", "is_demo"].includes(k)) delete e[k];
        Object.assign(e, clean, { updated_at: now });
        audit(db, u, "employee_update", `Updated ${e.full_name} (${e.code})`, e.id);
        return view(e);
      }
      const max = db.hr_employees.reduce((a, e) => Math.max(a, Number(e.code.replace(/\D/g, "")) || 0), 0);
      const e: Employee = { ...clean, id: uid("emp"), code: `EMP-${String(max + 1).padStart(3, "0")}`, created_at: now, updated_at: now };
      db.hr_employees.push(e);
      audit(db, u, "employee_add", `Added ${e.full_name} (${e.code})`, e.id);
      return view(e);
    });
  },
  async setStatus(input: { id: string; status: EmployeeStatus; left_date?: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      const e = db.hr_employees.find((x) => x.id === input.id);
      if (!e) throw new ApiError("not_found", "Employee not found.");
      e.status = input.status;
      if (input.status === "Left") e.left_date = input.left_date || new Date().toISOString().slice(0, 10); else delete e.left_date;
      e.updated_at = new Date().toISOString();
      audit(db, u, "employee_status", `${e.full_name} marked ${input.status}`, e.id);
      return view(e);
    });
  },
  async remove(input: { id: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      const e = db.hr_employees.find((x) => x.id === input.id);
      if (!e) throw new ApiError("not_found", "Employee not found.");
      if (db.hr_payroll.some((s) => s.lines.some((l) => l.employee_id === e.id))) throw new ApiError("in_use", "This employee is on a salary sheet. Mark them as Left instead of deleting.");
      db.hr_employees = db.hr_employees.filter((x) => x.id !== e.id);
      audit(db, u, "employee_delete", `Deleted ${e.full_name} (${e.code})`, e.id);
      return { ok: true as const };
    });
  },
};

function sheetView(s: PaySheet) {
  return { ...structuredClone(s), totals: sheetTotals(s.lines) };
}
const getSheet = (db: HrDB, month: string) => {
  if (!isMonthKey(month)) throw new ApiError("invalid", "Choose a month.");
  return db.hr_payroll.find((s) => s.month === month);
};
const mustSheet = (db: HrDB, month: string) => {
  const s = getSheet(db, month);
  if (!s) throw new ApiError("not_found", "Create the salary sheet for this month first.");
  return s;
};

export const payroll = {
  /** Every month that has a sheet, newest first, plus this month so it can be created. */
  async list() {
    await delay(); access();
    const db = read();
    const rows = db.hr_payroll.map((s) => ({ month: s.month, status: s.status, ...sheetTotals(s.lines), paid_date: s.paid_date })).sort((a, b) => b.month.localeCompare(a.month));
    return { sheets: rows, current_month: monthKey(), active_employees: db.hr_employees.filter((e) => onSheet(e, monthKey())).length };
  },
  async sheet(input: { month: string }) {
    await delay(); access();
    const s = getSheet(read(), input.month);
    return s ? sheetView(s) : null;
  },
  /** Creates the month's sheet, or (while it is a Draft) adds new staff and refreshes salaries. Safe to repeat. */
  async generate(input: { month: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      if (!isMonthKey(input.month)) throw new ApiError("invalid", "Choose a month.");
      let s = getSheet(db, input.month);
      if (s && s.status !== "Draft") throw new ApiError("invalid", `The ${input.month} sheet is ${s.status.toLowerCase()} and cannot be rebuilt. Reopen it first.`);
      const people = db.hr_employees.filter((e) => onSheet(e, input.month));
      if (!people.length) throw new ApiError("invalid", "There are no active employees for this month. Add employees first.");
      if (!s) {
        s = { id: `pay-${input.month}`, month: input.month, status: "Draft", lines: [], created_at: new Date().toISOString(), created_by: u.full_name };
        db.hr_payroll.push(s);
      }
      const old = new Map(s.lines.map((l) => [l.employee_id, l]));
      s.lines = people.map((e) => { const o = old.get(e.id); const bal = outstanding(db, e.id); return buildLine(e, o ? { bonus: o.bonus, overtime: o.overtime, advance: o.advance, other_deduction: o.other_deduction, absent_days: o.absent_days, note: o.note } : { advance: bal }, commissionFor(db, e.id, input.month, s!.skip_commissions), bal); });
      audit(db, u, "payroll_generate", `Salary sheet ${input.month}: ${s.lines.length} employees`, s.id);
      return sheetView(s);
    });
  },
  async saveLine(input: { month: string; employee_id: string } & Partial<MonthlyAdjust> & { note?: string }) {
    await delay(); access();
    return ctx((db) => {
      const s = mustSheet(db, input.month);
      if (s.status !== "Draft") throw new ApiError("invalid", `This sheet is ${s.status.toLowerCase()}. Reopen it to change amounts.`);
      const i = s.lines.findIndex((l) => l.employee_id === input.employee_id);
      const e = db.hr_employees.find((x) => x.id === input.employee_id);
      if (i < 0 || !e) throw new ApiError("not_found", "This employee is not on the sheet.");
      const days = num(input.absent_days, "Absent days", 31);
      s.lines[i] = buildLine(e, {
        bonus: num(input.bonus, "Bonus"), overtime: num(input.overtime, "Overtime"), advance: num(input.advance, "Advance"), other_deduction: num(input.other_deduction, "Other deduction"), absent_days: days,
        ...(input.note?.trim() ? { note: input.note.trim().slice(0, 200) } : {}),
      }, commissionFor(db, e.id, s.month, s.skip_commissions), outstanding(db, e.id));
      return sheetView(s);
    });
  },
  /** Draft only: leave one project's commission out of this month's sheet (it stays waiting) or put it back. */
  async commissionToggle(input: { month: string; key: string; include: boolean }) {
    await delay(); const u = access();
    return ctx((db) => {
      const s = mustSheet(db, input.month);
      if (s.status !== "Draft") throw new ApiError("invalid", `This sheet is ${s.status.toLowerCase()}. Reopen it to change commission.`);
      const skip = new Set(s.skip_commissions ?? []);
      if (input.include) skip.delete(input.key); else skip.add(input.key);
      s.skip_commissions = [...skip];
      s.lines = s.lines.map((l) => { const e = db.hr_employees.find((x) => x.id === l.employee_id); return e ? buildLine(e, { bonus: l.bonus, overtime: l.overtime, advance: l.advance, other_deduction: l.other_deduction, absent_days: l.absent_days, note: l.note }, commissionFor(db, e.id, s.month, s.skip_commissions), outstanding(db, e.id)) : l; });
      audit(db, u, "payroll_commission", `${input.include ? "Added" : "Skipped"} commission ${input.key} on ${s.month}`, s.id);
      return sheetView(s);
    });
  },
  async approve(input: { month: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      const s = mustSheet(db, input.month);
      if (s.status !== "Draft") throw new ApiError("invalid", `This sheet is already ${s.status.toLowerCase()}.`);
      s.status = "Approved"; s.approved_at = new Date().toISOString(); s.approved_by = u.full_name;
      audit(db, u, "payroll_approve", `Approved salary sheet ${s.month}`, s.id);
      return sheetView(s);
    });
  },
  async reopen(input: { month: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      const s = mustSheet(db, input.month);
      if (s.status === "Paid") throw new ApiError("invalid", "A paid sheet cannot be reopened.");
      s.status = "Draft"; delete s.approved_at; delete s.approved_by;
      audit(db, u, "payroll_reopen", `Reopened salary sheet ${s.month}`, s.id);
      return sheetView(s);
    });
  },
  /** Marks the sheet paid and records the salary cost in Accounts (one expense for the whole sheet). */
  async markPaid(input: { month: string; method: string; date?: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      const s = mustSheet(db, input.month);
      if (s.status !== "Approved") throw new ApiError("invalid", s.status === "Paid" ? "This sheet is already paid." : "Approve the sheet before paying.");
      const method = (PAY_METHODS_HR as readonly string[]).includes(input.method) ? input.method : "Cash";
      const date = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : new Date().toISOString().slice(0, 10);
      const net = sheetTotals(s.lines).net;
      const expense = { id: uid("exp"), date, category: "Salary", amount: net, paid_via: method, payee: "Staff", note: `Salary ${s.month}`, payroll_month: s.month, by_name: u.full_name, created_at: new Date().toISOString() };
      db.acc_expenses.push(expense);
      for (const l of s.lines) for (const it of l.commission_items ?? []) {
        const c = db.projects?.find((p) => p.id === it.project_id)?.commissions?.find((x) => `${it.project_id}:${x.id}` === it.key);
        if (c) { c.paid_month = s.month; c.paid_amount = it.amount; }
      }
      for (const l of s.lines) {
        let left = l.advance;
        for (const a of (db.hr_advances ?? []).filter((x) => x.employee_id === l.employee_id && x.amount - x.repaid > 0).sort((x, y) => x.date.localeCompare(y.date))) {
          if (left <= 0) break;
          const take = Math.min(left, round2(a.amount - a.repaid));
          a.repaid = round2(a.repaid + take); left = round2(left - take);
        }
      }
      s.status = "Paid"; s.paid_at = new Date().toISOString(); s.paid_by = u.full_name; s.pay_method = method; s.paid_date = date; s.expense_id = expense.id;
      audit(db, u, "payroll_paid", `Paid salary ${s.month}: BDT ${net} via ${method}`, s.id);
      return sheetView(s);
    });
  },
  async remove(input: { month: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      const s = mustSheet(db, input.month);
      if (s.status !== "Draft") throw new ApiError("invalid", "Only a draft sheet can be deleted.");
      db.hr_payroll = db.hr_payroll.filter((x) => x.id !== s.id);
      audit(db, u, "payroll_delete", `Deleted draft salary sheet ${s.month}`, s.id);
      return { ok: true as const };
    });
  },
};

/** Money given to staff before payday. It is taken back on the salary sheet (full or in parts). */
export const advances = {
  async list() {
    await delay(); access();
    const db = read();
    const name = (id: string) => db.hr_employees.find((e) => e.id === id)?.full_name ?? "Employee";
    const rows = [...(db.hr_advances ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((a) => ({ ...a, name: name(a.employee_id), balance: round2(a.amount - a.repaid) }));
    const ids = [...new Set(rows.map((r) => r.employee_id))];
    return { rows, balances: ids.map((id) => ({ employee_id: id, name: name(id), balance: outstanding(db, id) })).filter((b) => b.balance > 0), total_outstanding: round2(rows.reduce((t, r) => t + r.balance, 0)) };
  },
  async give(input: { employee_id: string; amount: number; date?: string; method?: string; note?: string }) {
    await delay(); const u = access();
    const amount = num(input.amount, "Advance amount");
    if (amount <= 0) throw new ApiError("invalid", "Enter the advance amount.");
    return ctx((db) => {
      const e = db.hr_employees.find((x) => x.id === input.employee_id);
      if (!e) throw new ApiError("not_found", "Choose an employee.");
      const date = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : new Date().toISOString().slice(0, 10);
      const method = (PAY_METHODS_HR as readonly string[]).includes(input.method ?? "") ? input.method! : "Cash";
      const exp = { id: uid("exp"), date, category: "Staff advance", amount, paid_via: method, payee: e.full_name, note: input.note?.trim() || "Salary advance", by_name: u.full_name, created_at: new Date().toISOString() };
      db.acc_expenses.push(exp);
      const a: Advance = { id: uid("adv"), employee_id: e.id, amount, date, method, ...(input.note?.trim() ? { note: input.note.trim().slice(0, 200) } : {}), repaid: 0, by_name: u.full_name, expense_id: exp.id, created_at: new Date().toISOString() };
      (db.hr_advances ??= []).push(a);
      audit(db, u, "advance_give", `Advance BDT ${amount} to ${e.full_name}`, a.id);
      return { id: a.id, balance: outstanding(db, e.id) };
    });
  },
  async remove(input: { id: string }) {
    await delay(); const u = access();
    return ctx((db) => {
      const a = (db.hr_advances ?? []).find((x) => x.id === input.id);
      if (!a) throw new ApiError("not_found", "Advance not found.");
      if (a.repaid > 0) throw new ApiError("in_use", "Part of this advance is already taken back. It cannot be deleted.");
      db.hr_advances = (db.hr_advances ?? []).filter((x) => x.id !== a.id);
      if (a.expense_id) db.acc_expenses = db.acc_expenses.filter((x) => x.id !== a.expense_id);
      audit(db, u, "advance_delete", `Deleted advance BDT ${a.amount}`, a.id);
      return { ok: true as const };
    });
  },
};
