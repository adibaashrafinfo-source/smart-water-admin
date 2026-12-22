import { useState } from "react";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Download, Plus, Printer, TrendingUp, Wallet, Receipt, PiggyBank } from "lucide-react";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Bars, err } from "@/components/inventory/shared";
import { Failed, Header, Loading, RangeBar, bdt, downloadCsv, iso, presetRange, type Range } from "./common";

const money = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

/* ---------------------------------------------------------------- overview */
export function AccountsOverview() {
  const [range, setRange] = useState<Range>(() => presetRange("month"));
  const q = useQuery({ queryKey: ["accounts", "overview", range], queryFn: () => api.accounts.overview(range), placeholderData: keepPreviousData });
  const d = q.data;
  const max = Math.max(1, ...(d?.series.flatMap((s) => [s.sales, Math.max(0, s.net)]) ?? [1]));
  return (
    <>
      <Header eyebrow="Accounts" title="Money at a glance" text="How much you sold, how much you earned, what you spent, and what is still to collect or pay.">
        <Link className="btn" to="/admin/accounts/expenses">+ Add expense</Link>
        <Link className="btn pri" to="/admin/accounts/payroll">Salary sheet</Link>
      </Header>
      <RangeBar value={range} onChange={setRange} />
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <>
          <section className="g4">
            <div className="card kpi"><div className="l">Sales<span className="ico t-red"><Receipt className="i" /></span></div><div className="v" style={{ fontSize: 28 }}>{bdt(d.sales.net)}</div><div className="d">{d.sales.invoices} invoices · before VAT, after discount and returns</div></div>
            <div className="card kpi"><div className="l">Profit on sales<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v" style={{ fontSize: 28 }}>{bdt(d.gross_profit)}</div><div className="d">{d.margin}% of sales · sales minus the cost of goods ({bdt(d.cogs)})</div></div>
            <div className="card kpi"><div className="l">Expenses<span className="ico t-warn"><Wallet className="i" /></span></div><div className="v" style={{ fontSize: 28 }}>{bdt(d.expenses.total)}</div><div className="d">Salary {bdt(d.expenses.salary)} · other {bdt(d.expenses.other)}</div></div>
            <div className="card kpi"><div className="l">Final profit<span className={`ico ${d.net_profit >= 0 ? "t-ok" : "t-red"}`}><PiggyBank className="i" /></span></div><div className="v" style={{ fontSize: 28, color: d.net_profit >= 0 ? "var(--ok, #0a7d3c)" : "var(--red)" }}>{bdt(d.net_profit)}</div><div className="d">Profit on sales minus all expenses</div></div>
          </section>

          <section className="g2" style={{ marginTop: 16 }}>
            <div className="card">
              <div className="ch"><h3>Last 6 months</h3><span className="b b-gray">BDT lakh</span></div>
              <div className="vb" role="img" aria-label="Sales and final profit by month">
                {d.series.map((s) => (
                  <div className="c" key={s.month} title={`${s.month}: sales ${money(s.sales)}, final profit ${money(s.net)}, expenses ${money(s.expenses)}`}>
                    <div className="pair"><i className="s" style={{ height: `${Math.max(1, (s.sales / max) * 100)}%` }} /><i style={{ height: `${Math.max(1, (Math.max(0, s.net) / max) * 100)}%` }} /></div><span>{s.month.slice(5)}/{s.month.slice(2, 4)}</span>
                  </div>
                ))}
              </div>
              <div className="key" style={{ marginTop: 14 }}><span><i style={{ background: "var(--red)" }} />Sales</span><span><i style={{ background: "var(--navy)" }} />Final profit</span></div>
            </div>
            <div className="card">
              <div className="ch"><h3>Where the money went</h3><span className="b b-gray">Expenses</span></div>
              <Bars rows={d.expenses.by_category.map((c) => ({ name: c.name, value: c.amount }))} red fmt={(n) => money(n)} />
            </div>
          </section>

          <section className="g3" style={{ marginTop: 16 }}>
            <div className="card">
              <div className="ch"><h3>Money received</h3><b>{bdt(d.money.collected)}</b></div>
              <Bars rows={d.money.by_method.map((m) => ({ name: m.method, value: m.amount }))} fmt={(n) => money(n)} />
              <p className="muted" style={{ marginTop: 10 }}>Paid out: suppliers {bdt(d.money.paid_suppliers)} · expenses {bdt(d.money.paid_expenses)}{d.money.refunds ? ` · refunds ${bdt(d.money.refunds)}` : ""}</p>
              <Link className="btn" style={{ marginTop: 8 }} to="/admin/accounts/cashbook">Open money in / out</Link>
            </div>
            <div className="card">
              <div className="ch"><h3>Customers still owe</h3><b>{bdt(d.receivable.total)}</b></div>
              <Bars rows={d.receivable.aging.map((a) => ({ name: a.bucket, value: a.amount }))} red fmt={(n) => money(n)} />
              <p className="muted" style={{ marginTop: 10 }}>{d.receivable.invoices} unpaid invoices. You still owe suppliers <b>{bdt(d.payable.total)}</b>.</p>
            </div>
            <div className="card">
              <div className="ch"><h3>Best selling products</h3><span className="b b-gray">By profit</span></div>
              <table className="tbl"><thead><tr><th>Product</th><th className="num">Sales</th><th className="num">Profit</th></tr></thead>
                <tbody>{d.top_products.map((p) => <tr key={p.name}><td>{p.name}</td><td className="num">{money(p.sales)}</td><td className="num">{money(p.profit)}</td></tr>)}{!d.top_products.length && <tr><td colSpan={3} className="muted">No sales in this period.</td></tr>}</tbody></table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

/* ---------------------------------------------------------- sales and profit */
const BY = [["day", "Each day"], ["month", "Each month"], ["product", "Each product"], ["category", "Each category"], ["customer", "Each customer"], ["invoice", "Each invoice"]] as const;

export function SalesProfitReport() {
  const [range, setRange] = useState<Range>(() => presetRange("month"));
  const [by, setBy] = useState<(typeof BY)[number][0]>("day");
  const q = useQuery({ queryKey: ["accounts", "sales", range, by], queryFn: () => api.accounts.salesReport({ ...range, by }), placeholderData: keepPreviousData });
  const d = q.data;
  return (
    <>
      <Header eyebrow="Accounts" title="Sales and profit report" text="Pick the dates and how to group them. Print it or download it for Excel.">
        {d && <button className="btn" type="button" onClick={() => downloadCsv(`sales-profit-${range.from}-to-${range.to}.csv`, d.columns, d.rows)}><Download size={15} /> Download for Excel</button>}
        <button className="btn pri" type="button" onClick={() => window.print()}><Printer size={15} /> Print</button>
      </Header>
      <RangeBar value={range} onChange={setRange} />
      <div className="row no-print" style={{ gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
        {BY.map(([v, l]) => <button key={v} type="button" className={`btn${by === v ? " pri" : ""}`} onClick={() => setBy(v)}>{l}</button>)}
      </div>
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <>
          <section className="g4">
            <div className="card kpi"><div className="l">Sales (before VAT)</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.totals.sales)}</div><div className="d">{d.totals.invoices} invoices</div></div>
            <div className="card kpi"><div className="l">Cost of goods</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.totals.cost)}</div></div>
            <div className="card kpi"><div className="l">Profit</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.totals.profit)}</div></div>
            <div className="card kpi"><div className="l">Margin</div><div className="v" style={{ fontSize: 26 }}>{d.totals.margin}%</div><div className="d">Profit ÷ sales</div></div>
          </section>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="scroll"><table className="tbl"><thead><tr>{d.columns.map((c, i) => <th key={c} className={i > 0 && typeof d.rows[0]?.[i] === "number" ? "num" : undefined}>{c}</th>)}</tr></thead>
              <tbody>{d.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === "number" ? "num" : undefined}>{typeof v === "number" ? money(v) : v}</td>)}</tr>)}
                {!d.rows.length && <tr><td colSpan={d.columns.length} className="muted">No sales in these dates.</td></tr>}</tbody></table></div>
          </div>
          <p className="muted" style={{ marginTop: 10 }}>Sales are before VAT and after discount. Returned items are taken out. Cost is the landed purchase price of the goods sold.</p>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ expenses */
export function ExpensesPage() {
  const qc = useQueryClient();
  const [range, setRange] = useState<Range>(() => presetRange("month"));
  const [category, setCategory] = useState("");
  const [edit, setEdit] = useState<null | { id?: string; date: string; category: string; amount: string; paid_via: string; payee: string; note: string }>(null);
  const q = useQuery({ queryKey: ["accounts", "expenses", range, category], queryFn: () => api.accounts.expenses({ ...range, ...(category ? { category } : {}) }), placeholderData: keepPreviousData });
  const d = q.data;
  const save = useMutation({
    mutationFn: () => api.accounts.saveExpense({ ...(edit!.id ? { id: edit!.id } : {}), date: edit!.date, category: edit!.category, amount: Number(edit!.amount), paid_via: edit!.paid_via, payee: edit!.payee, note: edit!.note }),
    onSuccess: async () => { toast.success("Expense saved"); setEdit(null); await qc.invalidateQueries({ queryKey: ["accounts"] }); },
    onError: err,
  });
  const del = async (id: string) => { if (!window.confirm("Delete this expense?")) return; try { await api.accounts.deleteExpense({ id }); toast.success("Deleted"); await qc.invalidateQueries({ queryKey: ["accounts"] }); } catch (e) { err(e); } };
  const open = () => setEdit({ date: iso(new Date()), category: "Office supplies", amount: "", paid_via: "Cash", payee: "", note: "" });
  return (
    <>
      <Header eyebrow="Accounts" title="Expenses" text="Write down every cost: rent, bills, fuel, repairs. Salary comes from the Salary sheet.">
        <button className="btn pri" type="button" onClick={open}><Plus size={15} /> Add expense</button>
      </Header>
      <RangeBar value={range} onChange={setRange} />
      <div className="row no-print" style={{ gap: 8, margin: "0 0 14px" }}>
        <select className="in" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} style={{ maxWidth: 260 }}>
          <option value="">All categories</option>{d?.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        {d && <b style={{ alignSelf: "center" }}>Total {bdt(d.total)}</b>}
      </div>
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <div className="card"><div className="scroll"><table className="tbl">
          <thead><tr><th>Date</th><th>What for</th><th>Paid to</th><th>Paid by</th><th className="num">Amount</th><th className="no-print" /></tr></thead>
          <tbody>{d.rows.map((e) => (
            <tr key={e.id}><td>{e.date}</td><td><b>{e.category}</b>{e.note && <small style={{ display: "block" }} className="muted">{e.note}</small>}</td><td>{e.payee ?? ""}</td><td>{e.paid_via}</td><td className="num">{money(e.amount)}</td>
              <td className="no-print" style={{ whiteSpace: "nowrap" }}>{e.payroll_month ? <span className="b b-gray">From salary sheet</span> : <>
                <button className="btn" type="button" onClick={() => setEdit({ id: e.id, date: e.date, category: e.category, amount: String(e.amount), paid_via: e.paid_via, payee: e.payee ?? "", note: e.note ?? "" })}>Edit</button>{" "}
                <button className="btn" type="button" onClick={() => del(e.id)}>Delete</button></>}</td></tr>
          ))}{!d.rows.length && <tr><td colSpan={6} className="muted">No expenses in these dates.</td></tr>}</tbody></table></div></div>
      )}
      {edit && d && (
        <Dialog open onOpenChange={(o) => !o && setEdit(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>{edit.id ? "Edit expense" : "Add expense"}</DialogTitle><DialogDescription>Fill the amount and what it was for.</DialogDescription></DialogHeader>
            <div style={{ display: "grid", gap: 10 }}>
              <label className="fld"><span>Date</span><input className="in" type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} /></label>
              <label className="fld"><span>What for</span><select className="in" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{d.categories.filter((c) => c !== "Salary").map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="fld"><span>Amount (BDT)</span><input className="in" inputMode="decimal" autoFocus value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value.replace(/[^\d.]/g, "") })} /></label>
              <label className="fld"><span>Paid by</span><select className="in" value={edit.paid_via} onChange={(e) => setEdit({ ...edit, paid_via: e.target.value })}>{d.pay_via.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="fld"><span>Paid to (optional)</span><input className="in" value={edit.payee} onChange={(e) => setEdit({ ...edit, payee: e.target.value })} /></label>
              <label className="fld"><span>Note (optional)</span><input className="in" value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></label>
            </div>
            <DialogFooter><button className="btn" type="button" onClick={() => setEdit(null)}>Cancel</button><button className="btn pri" type="button" disabled={save.isPending || !edit.amount} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save"}</button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ cashbook */
export function CashbookPage() {
  const [range, setRange] = useState<Range>(() => presetRange("month"));
  const q = useQuery({ queryKey: ["accounts", "cashbook", range], queryFn: () => api.accounts.cashbook(range), placeholderData: keepPreviousData });
  const d = q.data;
  return (
    <>
      <Header eyebrow="Accounts" title="Money in and out" text="Every payment received and every payment made, newest first.">
        {d && <button className="btn" type="button" onClick={() => downloadCsv(`money-in-out-${range.from}-to-${range.to}.csv`, ["Date", "In/Out", "Details", "Paid by", "Amount"], d.rows.map((r) => [r.date, r.type === "in" ? "In" : "Out", r.label, r.method, r.amount]))}><Download size={15} /> Download for Excel</button>}
        <button className="btn pri" type="button" onClick={() => window.print()}><Printer size={15} /> Print</button>
      </Header>
      <RangeBar value={range} onChange={setRange} />
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <>
          <section className="g3">
            <div className="card kpi"><div className="l">Money in</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.money_in)}</div></div>
            <div className="card kpi"><div className="l">Money out</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.money_out)}</div></div>
            <div className="card kpi"><div className="l">Difference</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.net)}</div></div>
          </section>
          <div className="card" style={{ marginTop: 16 }}><div className="scroll"><table className="tbl">
            <thead><tr><th>Date</th><th>Details</th><th>Paid by</th><th className="num">In</th><th className="num">Out</th></tr></thead>
            <tbody>{d.rows.map((r, i) => <tr key={i}><td>{r.date}</td><td>{r.label}</td><td>{r.method}</td><td className="num">{r.type === "in" ? money(r.amount) : ""}</td><td className="num">{r.type === "out" ? money(r.amount) : ""}</td></tr>)}
              {!d.rows.length && <tr><td colSpan={5} className="muted">Nothing in these dates.</td></tr>}</tbody></table></div></div>
        </>
      )}
    </>
  );
}

/* ---------------------------------------------------------------------- dues */
export function DuesPage() {
  const q = useQuery({ queryKey: ["accounts", "dues"], queryFn: () => api.accounts.dues() });
  const d = q.data;
  return (
    <>
      <Header eyebrow="Accounts" title="Who owes whom" text="Customers who still have to pay you, and suppliers you still have to pay."><button className="btn pri" type="button" onClick={() => window.print()}><Printer size={15} /> Print</button></Header>
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <>
          <section className="g3">
            <div className="card kpi"><div className="l">Customers owe you</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.receivable)}</div></div>
            <div className="card kpi"><div className="l">You owe suppliers</div><div className="v" style={{ fontSize: 26 }}>{bdt(d.payable)}</div></div>
            <div className="card"><div className="ch"><h3>How old are the dues</h3></div><Bars rows={d.aging.map((a) => ({ name: a.bucket, value: a.amount }))} red fmt={(n) => money(n)} /></div>
          </section>
          <section className="g2" style={{ marginTop: 16 }}>
            <div className="card"><div className="ch"><h3>Customers to collect from</h3></div><table className="tbl"><thead><tr><th>Customer</th><th className="num">Invoices</th><th>Oldest</th><th className="num">Due</th></tr></thead>
              <tbody>{d.customers.map((c) => <tr key={c.name}><td>{c.name}</td><td className="num">{c.invoices}</td><td>{c.oldest}</td><td className="num"><b>{money(c.due)}</b></td></tr>)}{!d.customers.length && <tr><td colSpan={4} className="muted">Everyone has paid.</td></tr>}</tbody></table></div>
            <div className="card"><div className="ch"><h3>Suppliers to pay</h3></div><table className="tbl"><thead><tr><th>Supplier</th><th className="num">Bills</th><th>Next due</th><th className="num">Due</th></tr></thead>
              <tbody>{d.suppliers.map((c) => <tr key={c.name}><td>{c.name}</td><td className="num">{c.bills}</td><td>{c.next_due}</td><td className="num"><b>{money(c.due)}</b></td></tr>)}{!d.suppliers.length && <tr><td colSpan={4} className="muted">Nothing to pay.</td></tr>}</tbody></table></div>
          </section>
        </>
      )}
    </>
  );
}
