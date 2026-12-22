import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Printer } from "lucide-react";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { Failed, Header, Loading, bdt, downloadCsv, iso } from "@/components/accounts/common";
import { monthKey, monthLabel } from "@/lib/rules/payroll";

type Sheet = NonNullable<Awaited<ReturnType<typeof api.payroll.sheet>>>;
type Line = Sheet["lines"][number];
const money = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
const tone = (s: string) => (s === "Paid" ? "b-ok" : s === "Approved" ? "b-navy" : "b-warn");

function NumCell({ value, disabled, onCommit, width = 86 }: { value: number; disabled: boolean; onCommit: (v: number) => void; width?: number }) {
  const [v, setV] = useState(String(value || ""));
  useEffect(() => setV(String(value || "")), [value]);
  if (disabled) return <span>{value ? money(value) : "–"}</span>;
  return <input className="in" inputMode="decimal" aria-label="amount" value={v} placeholder="0" style={{ width, textAlign: "right", padding: "6px 8px" }}
    onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))} onBlur={() => { const x = Number(v) || 0; if (x !== value) onCommit(x); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

export function PayrollPage() {
  const qc = useQueryClient();
  const [month, setMonth] = useState(monthKey());
  const [payOpen, setPayOpen] = useState(false);
  const [method, setMethod] = useState("Bank");
  const [date, setDate] = useState(iso(new Date()));
  const list = useQuery({ queryKey: ["hr", "payroll", "list"], queryFn: () => api.payroll.list() });
  const sheet = useQuery({ queryKey: ["hr", "payroll", "sheet", month], queryFn: () => api.payroll.sheet({ month }) });
  const s = sheet.data ?? null;
  const refresh = () => qc.invalidateQueries({ queryKey: ["hr"] });
  const put = (m: string, d: Sheet | null) => qc.setQueryData(["hr", "payroll", "sheet", m], d);

  const act = useMutation({
    mutationFn: (fn: () => Promise<Sheet | { ok: true }>) => fn(),
    onSuccess: async (r) => { if ("lines" in r) put(month, r); else put(month, null); await refresh(); },
    onError: err,
  });
  const saveLine = async (l: Line, patch: Partial<Line>) => {
    try {
      const next = { bonus: l.bonus, overtime: l.overtime, advance: l.advance, other_deduction: l.other_deduction, absent_days: l.absent_days, ...patch };
      put(month, await api.payroll.saveLine({ month, employee_id: l.employee_id, bonus: next.bonus, overtime: next.overtime, advance: next.advance, other_deduction: next.other_deduction, absent_days: next.absent_days, ...(l.note ? { note: l.note } : {}) }));
    } catch (e) { err(e); await refresh(); }
  };
  const draft = s?.status === "Draft";
  const csv = () => s && downloadCsv(`salary-sheet-${s.month}.csv`, ["Code", "Name", "Job", "Gross", "Bonus", "Overtime", "Project commission", "Absent days", "Absent cut", "Fixed cut", "Advance", "Other cut", "Net pay", "Pay by", "Account"],
    s.lines.map((l) => [l.code, l.name, l.designation, l.gross, l.bonus, l.overtime, l.commission, l.absent_days, l.absent_deduction, l.salary.fixed_deduction, l.advance, l.other_deduction, l.net, l.pay_method, l.bank_account ?? ""]));

  return (
    <>
      <Header eyebrow="Accounts" title="Salary sheet" text="Create the sheet once a month. Commission from completed projects is added for you (skip it if not yet). Fill bonus, overtime and cuts, approve it, then mark it paid. Paid salary shows up in Expenses automatically.">
        {s && <button className="btn" type="button" onClick={csv}><Download size={15} /> Download for Excel</button>}
        {s && <button className="btn pri" type="button" onClick={() => window.print()}><Printer size={15} /> Print</button>}
      </Header>

      <div className="row no-print" style={{ gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 14 }}>
        <label className="row" style={{ gap: 8, alignItems: "center" }}><b>Month</b><input className="in" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 170 }} /></label>
        {list.data?.sheets.slice(0, 6).map((x) => <button key={x.month} type="button" className={`btn${x.month === month ? " pri" : ""}`} onClick={() => setMonth(x.month)}>{monthLabel(x.month)} · {x.status}</button>)}
      </div>

      {sheet.isError && <Failed error={sheet.error} />}
      {sheet.isLoading ? <Loading /> : !s ? (
        <div className="card" style={{ textAlign: "center", padding: 36 }}>
          <h3>No salary sheet for {monthLabel(month)} yet</h3>
          <p className="muted" style={{ margin: "8px 0 18px" }}>{list.data?.active_employees ?? 0} employees will be added with their monthly salary. You can change amounts after.</p>
          <button className="btn pri" type="button" disabled={act.isPending} onClick={() => act.mutate(() => api.payroll.generate({ month }))}>{act.isPending ? "Creating…" : `Create salary sheet for ${monthLabel(month)}`}</button>
        </div>
      ) : (
        <>
          <div className="print-only" style={{ marginBottom: 12 }}><h2>Salary sheet · {monthLabel(s.month)}</h2><p>Smart Water & Technologies</p></div>
          <section className="g4">
            <div className="card kpi"><div className="l">Employees</div><div className="v">{s.totals.employees}</div><div className="d"><span className={`b ${tone(s.status)}`}>{s.status}</span></div></div>
            <div className="card kpi"><div className="l">Monthly salaries</div><div className="v" style={{ fontSize: 26 }}>{bdt(s.totals.gross)}</div><div className="d">+ bonus/overtime {bdt(s.totals.bonus_overtime)}{s.totals.commission ? ` + commission ${bdt(s.totals.commission)}` : ""}</div></div>
            <div className="card kpi"><div className="l">Cuts</div><div className="v" style={{ fontSize: 26 }}>{bdt(s.totals.deductions)}</div><div className="d">Absent, advance, fixed, other</div></div>
            <div className="card kpi"><div className="l">To pay</div><div className="v" style={{ fontSize: 26 }}>{bdt(s.totals.net)}</div>{s.paid_date && <div className="d">Paid {s.paid_date} by {s.pay_method}</div>}</div>
          </section>

          <div className="row no-print" style={{ gap: 8, flexWrap: "wrap", margin: "16px 0" }}>
            {draft && <button className="btn" type="button" onClick={() => act.mutate(() => api.payroll.generate({ month }))}>Refresh from employee list</button>}
            {draft && <button className="btn pri" type="button" onClick={() => act.mutate(() => api.payroll.approve({ month }))}>Approve sheet</button>}
            {s.status === "Approved" && <button className="btn pri" type="button" onClick={() => setPayOpen(true)}>Mark as paid</button>}
            {s.status !== "Draft" && s.status !== "Paid" && <button className="btn" type="button" onClick={() => act.mutate(() => api.payroll.reopen({ month }))}>Reopen to change</button>}
            {draft && <button className="btn" type="button" onClick={() => { if (window.confirm("Delete this draft sheet?")) act.mutate(() => api.payroll.remove({ month })); }}>Delete draft</button>}
          </div>

          <div className="card"><div className="scroll"><table className="tbl" style={{ minWidth: 1120 }}>
            <thead><tr><th>Employee</th><th className="num">Monthly salary</th><th className="num">Bonus</th><th className="num">Overtime</th><th className="num">Project commission</th><th className="num">Absent days</th><th className="num">Advance back</th><th className="num">Other cut</th><th className="num">Fixed cut</th><th className="num">Net pay</th></tr></thead>
            <tbody>{s.lines.map((l) => (
              <tr key={l.employee_id}>
                <td><b>{l.name}</b><small style={{ display: "block" }} className="muted">{l.code} · {l.designation}</small></td>
                <td className="num">{money(l.gross)}</td>
                <td className="num"><NumCell value={l.bonus} disabled={!draft} onCommit={(v) => saveLine(l, { bonus: v })} /></td>
                <td className="num"><NumCell value={l.overtime} disabled={!draft} onCommit={(v) => saveLine(l, { overtime: v })} /></td>
                <td className="num">{l.commission ? <b style={{ color: "var(--ok)" }}>+{money(l.commission)}</b> : "–"}
                  {l.commission_items?.map((c) => <small key={c.key} style={{ display: "block" }} className="muted">{c.number} · {c.percent}% of {money(c.base)}{draft && <> · <button className="lnk" type="button" onClick={() => act.mutate(() => api.payroll.commissionToggle({ month, key: c.key, include: false }))}>Skip</button></>}</small>)}
                  {draft && l.commission_skipped?.map((c) => <small key={c.key} style={{ display: "block" }} className="muted"><s>{c.number} {money(c.amount)}</s> · <button className="lnk" type="button" onClick={() => act.mutate(() => api.payroll.commissionToggle({ month, key: c.key, include: true }))}>Add back</button></small>)}
                </td>
                <td className="num"><NumCell value={l.absent_days} disabled={!draft} width={60} onCommit={(v) => saveLine(l, { absent_days: v })} />{l.absent_deduction ? <small style={{ display: "block" }} className="muted">−{money(l.absent_deduction)}</small> : null}</td>
                <td className="num"><NumCell value={l.advance} disabled={!draft} onCommit={(v) => saveLine(l, { advance: v })} />{l.advance_balance ? <small style={{ display: "block" }} className="muted">advance owed {money(l.advance_balance)}</small> : null}</td>
                <td className="num"><NumCell value={l.other_deduction} disabled={!draft} onCommit={(v) => saveLine(l, { other_deduction: v })} /></td>
                <td className="num">{l.salary.fixed_deduction ? money(l.salary.fixed_deduction) : "–"}</td>
                <td className="num"><b>{money(l.net)}</b></td>
              </tr>
            ))}</tbody>
            <tfoot><tr><td><b>Total</b></td><td className="num"><b>{money(s.totals.gross)}</b></td><td colSpan={2} className="num"><b>{money(s.totals.bonus_overtime)}</b></td><td className="num"><b>{money(s.totals.commission)}</b></td><td colSpan={4} className="num"><b>{money(s.totals.deductions)}</b></td><td className="num"><b>{money(s.totals.net)}</b></td></tr></tfoot>
          </table></div></div>
          <p className="muted no-print" style={{ marginTop: 10 }}>One absent day cuts one thirtieth of the monthly salary. Type an amount and press Enter or click outside to save it.</p>
          <div className="print-only" style={{ display: "none", marginTop: 48, justifyContent: "space-between", gap: 40 }}><span>Prepared by: ____________</span><span>Approved by: ____________</span><span>Received by: ____________</span></div>
        </>
      )}

      {payOpen && s && (
        <Dialog open onOpenChange={(o) => !o && setPayOpen(false)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Mark salary as paid</DialogTitle><DialogDescription>{bdt(s.totals.net)} for {monthLabel(s.month)}. This is saved in Expenses as “Salary”.</DialogDescription></DialogHeader>
            <div style={{ display: "grid", gap: 10 }}>
              <label className="fld"><span>Paid by</span><select className="in" value={method} onChange={(e) => setMethod(e.target.value)}><option>Bank</option><option>Cash</option><option>bKash</option><option>Nagad</option></select></label>
              <label className="fld"><span>Payment date</span><input className="in" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            </div>
            <DialogFooter><button className="btn" type="button" onClick={() => setPayOpen(false)}>Cancel</button><button className="btn pri" type="button" onClick={() => { setPayOpen(false); act.mutate(() => api.payroll.markPaid({ month, method, date })); }}>Confirm payment</button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
