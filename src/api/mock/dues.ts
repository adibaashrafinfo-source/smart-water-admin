// api.dues.*: which customer owes how much, receive a part payment, set the next due date, remind the admin 3 days before.
import { ApiError } from "./model";
import { delay, requireRoles, uid } from "./util";
import { sdb, tx, creditOf, getInv, type DB, type PayMethod, type SalesInvoice } from "./sales";
import { audit } from "./stock";
import { daysToDue } from "@/lib/rules/pos";
import { round2 } from "@/lib/rules/money";

const VIEW = ["admin", "accounts", "cashier", "store_manager", "sales_manager"] as const;
const RECEIVE = ["admin", "accounts", "cashier"] as const;
const METHODS: PayMethod[] = ["Cash", "Bank", "bKash", "Nagad", "Card"];
export const REMIND_DAYS = 3;

const balanceOf = (db: DB, i: SalesInvoice) => round2(Math.max(0, i.total - i.paid - creditOf(db, i.id)));
/** Invoices sold on credit before due dates existed count as due 15 days after the sale. */
const dueOf = (i: SalesInvoice) => i.due_date ?? new Date(new Date(i.created_at).getTime() + 15 * 86400000).toISOString().slice(0, 10);

export const dues = {
  async list() {
    await delay(); const u = requireRoles([...VIEW]);
    const db = sdb();
    const by = new Map<string, { customer_id: string; name: string; phone?: string | undefined; invoices: { id: string; number: string; date: string; total: number; paid: number; balance: number; due_date: string; days: number }[] }>();
    for (const i of db.sales_invoices) {
      const bal = balanceOf(db, i); if (bal <= 0) continue;
      const c = db.customers.find((x) => x.id === i.customer_id);
      const row = by.get(i.customer_id) ?? { customer_id: i.customer_id, name: c?.name ?? "Walk-in customer", phone: c?.phone, invoices: [] };
      const due = dueOf(i);
      row.invoices.push({ id: i.id, number: i.number, date: i.created_at, total: i.total, paid: i.paid, balance: bal, due_date: due, days: daysToDue(due) });
      by.set(i.customer_id, row);
    }
    const rows = [...by.values()].map((r) => {
      const invoices = r.invoices.sort((a, b) => a.due_date.localeCompare(b.due_date));
      return { ...r, invoices, total_due: round2(invoices.reduce((a, x) => a + x.balance, 0)), next_due: invoices[0]!.due_date, next_days: invoices[0]!.days, overdue: invoices.some((x) => x.days < 0) };
    }).sort((a, b) => a.next_due.localeCompare(b.next_due));
    return {
      rows, totals: { due: round2(rows.reduce((a, r) => a + r.total_due, 0)), customers: rows.length, overdue: round2(rows.reduce((a, r) => a + r.invoices.filter((x) => x.days < 0).reduce((s, x) => s + x.balance, 0), 0)), soon: rows.reduce((a, r) => a + r.invoices.filter((x) => x.days >= 0 && x.days <= REMIND_DAYS).length, 0) },
      can_receive: u.roles.some((r) => (RECEIVE as readonly string[]).includes(r)), methods: METHODS,
    };
  },
  /** Take a full or part payment and (optionally) set the date the rest is promised. */
  async receive(input: { invoice_id: string; method: PayMethod; amount: number; reference?: string; next_due_date?: string }) {
    await delay(); const u = requireRoles([...RECEIVE]);
    if (!(input.amount > 0)) throw new ApiError("invalid", "Enter an amount above 0.");
    if (!METHODS.includes(input.method)) throw new ApiError("invalid", "Choose how the money was paid.");
    if (input.next_due_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.next_due_date)) throw new ApiError("invalid", "Choose a valid next due date.");
    return tx((db) => {
      const i = getInv(db, input.invoice_id);
      const bal = balanceOf(db, i);
      if (input.amount > bal + 0.005) throw new ApiError("invalid", `Only ${bal} is due on ${i.number}.`);
      i.paid = round2(i.paid + input.amount);
      db.sale_payments.push({ id: uid("pay"), invoice_id: i.id, method: input.method, amount: round2(input.amount), reference: input.reference?.trim() || undefined, at: new Date().toISOString(), by_name: u.full_name });
      const left = balanceOf(db, i);
      if (left > 0 && input.next_due_date) { i.due_date = input.next_due_date; delete i.due_notice; }
      audit(db, u, "due_receive", "sales_invoices", `${i.number}: ${input.method} ${input.amount}${left > 0 ? `, ${left} still due` : ", cleared"}`);
      return { balance: left, due_date: left > 0 ? i.due_date ?? dueOf(i) : undefined };
    });
  },
  async setDueDate(input: { invoice_id: string; due_date: string }) {
    await delay(); const u = requireRoles([...RECEIVE]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.due_date)) throw new ApiError("invalid", "Choose a valid date.");
    return tx((db) => { const i = getInv(db, input.invoice_id); i.due_date = input.due_date; delete i.due_notice; audit(db, u, "due_date", "sales_invoices", `${i.number}: next payment ${input.due_date}`); return { ok: true as const }; });
  },
  /** Tells every admin (once per due date) about credit bills that fall due within 3 days or are overdue. Safe to call often. */
  async remind() {
    await delay(40, 80); requireRoles([...VIEW]);
    return tx((db) => {
      const admins = db.users.filter((x) => x.is_active !== false && x.roles.includes("admin"));
      let created = 0;
      for (const i of db.sales_invoices) {
        const bal = balanceOf(db, i); if (bal <= 0) continue;
        const due = dueOf(i), days = daysToDue(due);
        if (days > REMIND_DAYS || i.due_notice === due) continue;
        const cust = db.customers.find((c) => c.id === i.customer_id)?.name ?? "Customer";
        const when = days < 0 ? `was due ${-days} day${days === -1 ? "" : "s"} ago` : days === 0 ? "is due today" : `is due in ${days} day${days === 1 ? "" : "s"}`;
        for (const a of admins) db.notifications.unshift({ id: uid("n"), is_read: false, created_at: new Date().toISOString(), user_id: a.id, title: "Due collection notice", body: `${cust}: BDT ${bal.toLocaleString("en-IN")} on ${i.number} ${when}.`, link: "/admin/inventory/dues" });
        i.due_notice = due; created++;
      }
      return { created };
    });
  },
};
