import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err } from "./shared";
import { formatLakh } from "@/lib/rules/money";

type Data = Awaited<ReturnType<typeof api.dues.list>>;
type Row = Data["rows"][number];
type Inv = Row["invoices"][number];
const when = (d: number) => (d < 0 ? `${-d} day${d === -1 ? "" : "s"} late` : d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`);
const tomorrowPlus = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

export function DuesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["inventory", "dues"], queryFn: () => api.dues.list() });
  const [open, setOpen] = useState<string | null>(null);
  const [pay, setPay] = useState<{ row: Row; inv: Inv } | null>(null);
  const [find, setFind] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["inventory"] });
  // Tell the admins about bills due within 3 days (once per due date).
  useEffect(() => { void api.dues.remind().then((r) => { if (r.created) void qc.invalidateQueries({ queryKey: ["notifications"] }); }).catch(() => undefined); }, [qc]);
  const d = q.data;
  const rows = (d?.rows ?? []).filter((r) => !find.trim() || `${r.name} ${r.phone ?? ""}`.toLowerCase().includes(find.trim().toLowerCase()));

  return (
    <>
      <div className="ph"><div><div className="eyebrow">Sales</div><h1>Customer dues</h1><p>Who has not paid yet, how much, and when they promised to pay. The admin gets a notice 3 days before a due date.</p></div></div>
      <section className="g4">
        <div className="card kpi"><div className="l">Total to collect</div><div className="v">BDT {formatLakh(d?.totals.due ?? 0)}</div></div>
        <div className="card kpi"><div className="l">Customers with dues</div><div className="v">{d?.totals.customers ?? 0}</div></div>
        <div className="card kpi"><div className="l">Overdue</div><div className="v" style={{ color: d?.totals.overdue ? "var(--red-d)" : undefined }}>BDT {formatLakh(d?.totals.overdue ?? 0)}</div></div>
        <div className="card kpi"><div className="l">Due in 3 days</div><div className="v">{d?.totals.soon ?? 0}</div><div className="d">bills</div></div>
      </section>
      <section className="card">
        <div className="ch"><h3>Customers who owe</h3><input className="in" style={{ maxWidth: 260 }} type="search" placeholder="Search customer or phone" aria-label="Search customer" value={find} onChange={(e) => setFind(e.target.value)} /></div>
        {q.isLoading ? <p className="muted">Loading…</p> : !rows.length ? <p className="muted" style={{ padding: 16 }}>{find ? "No customer matches." : "No dues. Every bill is paid. 🎉"}</p> : (
          <ul className="due-list">
            {rows.map((r) => (
              <li key={r.customer_id} className={open === r.customer_id ? "open" : ""}>
                <button type="button" className="due-head" aria-expanded={open === r.customer_id} onClick={() => setOpen(open === r.customer_id ? null : r.customer_id)}>
                  <span className="due-name"><b>{r.name}</b><small>{r.phone ?? "No phone"} · {r.invoices.length} unpaid bill{r.invoices.length > 1 ? "s" : ""}</small></span>
                  <span className={`b ${r.overdue ? "b-red" : r.next_days <= 3 ? "b-warn" : "b-gray"}`}>Next payment {when(r.next_days)}</span>
                  <b className="due-amt">BDT {formatLakh(r.total_due)}</b>
                </button>
                {open === r.customer_id && (
                  <table className="tbl tight" style={{ marginTop: 8 }}>
                    <thead><tr><th>Invoice</th><th className="num">Total</th><th className="num">Paid</th><th className="num">Still due</th><th>Next payment date</th><th /></tr></thead>
                    <tbody>{r.invoices.map((i) => (
                      <tr key={i.id}><td><b>{i.number}</b></td><td className="num">{formatLakh(i.total)}</td><td className="num">{formatLakh(i.paid)}</td><td className="num"><b>{formatLakh(i.balance)}</b></td>
                        <td>{i.due_date} <span className={i.days < 0 ? "b b-red" : "muted"}>{when(i.days)}</span></td>
                        <td>{d?.can_receive && <button className="btn sm pri" type="button" onClick={() => setPay({ row: r, inv: i })}>Receive payment</button>}</td></tr>
                    ))}</tbody>
                  </table>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {pay && d && <PayDialog row={pay.row} inv={pay.inv} methods={d.methods} onClose={() => setPay(null)} onDone={refresh} />}
    </>
  );
}

function PayDialog({ row, inv, methods, onClose, onDone }: { row: Row; inv: Inv; methods: string[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [amount, setAmount] = useState(String(inv.balance));
  const [method, setMethod] = useState("Cash");
  const [ref, setRef] = useState("");
  const [next, setNext] = useState(tomorrowPlus(7));
  const [busy, setBusy] = useState(false);
  const amt = Number(amount) || 0;
  const left = Math.max(0, Math.round((inv.balance - amt) * 100) / 100);
  async function go() {
    setBusy(true);
    try {
      const r = await api.dues.receive({ invoice_id: inv.id, method: method as never, amount: amt, ...(ref.trim() ? { reference: ref.trim() } : {}), ...(left > 0 ? { next_due_date: next } : {}) });
      toast.success(r.balance > 0 ? `Received. BDT ${formatLakh(r.balance)} still due, next payment ${r.due_date}.` : "Received. This bill is fully paid.");
      await onDone(); onClose();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="uh-dlg sm:max-w-[520px]">
        <DialogHeader><DialogTitle>Receive payment · {inv.number}</DialogTitle><DialogDescription>{row.name}. Still due BDT {formatLakh(inv.balance)}. Part payment is fine.</DialogDescription></DialogHeader>
        <div style={{ display: "grid", gap: 12 }}>
          <label className="fld"><span>Amount received (BDT)</span><input className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></label>
          <div className="fld"><span>Paid by</span><div className="pm-row">{methods.map((m) => <button key={m} type="button" className={`pm${method === m ? " on" : ""}`} onClick={() => setMethod(m)}>{m === "Bank" ? "Bank transfer" : m}</button>)}</div></div>
          {method !== "Cash" && <label className="fld"><span>Transaction / reference no.</span><input className="in" value={ref} onChange={(e) => setRef(e.target.value)} /></label>}
          {left > 0 && <label className="fld"><span>Next payment date (BDT {formatLakh(left)} will still be due)</span><input className="in" type="date" value={next} onChange={(e) => setNext(e.target.value)} /></label>}
        </div>
        <DialogFooter className="uh-dlg-foot"><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy || amt <= 0 || amt > inv.balance} onClick={go}>{busy ? "Saving…" : "Save payment"}</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
