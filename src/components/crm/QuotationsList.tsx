import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { FileText, Clock, Check, AlertTriangle } from "lucide-react";
import { api } from "@/api";
import { formatLakh } from "@/lib/rules/money";
import { lakhCr } from "@/lib/rules/crm";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err, dayMon } from "@/components/inventory/shared";
import { Benefit } from "@/components/inventory/ProductsPage";

export const quoteTone = (s: string) => ({ Draft: "b-gray", "Awaiting approval": "b-warn", Sent: "b-teal", Approved: "b-ok", Rejected: "b-red", Expired: "b-gray", Superseded: "b-gray" } as Record<string, string>)[s] ?? "b-gray";
const STATUSES = ["Draft", "Awaiting approval", "Sent", "Approved", "Rejected", "Expired"];
type F = { status?: string | undefined; owner?: string | undefined; branch?: string | undefined; days?: number | undefined };

export function QuotationsList() {
  const [f, setF] = useState<F>({});
  const { data } = useSuspenseQuery({ queryKey: ["crm", "quotations", f], queryFn: () => api.quotations.list(f) });
  const [add, setAdd] = useState(false);
  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">06 · Quotation Management</div><h1>Quotations</h1><p>Every quotation with its version, value, status and whether the customer has opened it.</p></div>
        {data.can_create && <div className="acts"><Link className="btn" to="/admin/crm/surveys/new">New site survey</Link><button className="btn pri" type="button" onClick={() => setAdd(true)}>+ New quotation</button></div>}
      </div>
      <section className="g4">
        <div className="card kpi"><div className="l">Open quotations<span className="ico t-navy"><FileText className="i" /></span></div><div className="v">{data.kpi.open}</div><div className="d">Draft, waiting or sent</div></div>
        <div className="card kpi"><div className="l">Open value<span className="ico t-teal"><Clock className="i" /></span></div><div className="v">{lakhCr(data.kpi.open_value)}</div><div className="d">BDT, including VAT</div></div>
        <div className="card kpi"><div className="l">Win rate<span className="ico t-ok"><Check className="i" /></span></div><div className="v">{data.kpi.win_rate}%</div><div className="d">Of decided quotations</div></div>
        <div className="card kpi"><div className="l">Awaiting approval<span className="ico t-red"><AlertTriangle className="i" /></span></div><div className="v">{data.kpi.awaiting}</div><div className="d">Discount above the limit</div></div>
      </section>
      <div className="card">
        <div className="row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
          <select className="btn" aria-label="Status" value={f.status ?? ""} onChange={(e) => setF({ ...f, status: e.target.value || undefined })}><option value="">Status: All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <select className="btn" aria-label="Owner" value={f.owner ?? ""} onChange={(e) => setF({ ...f, owner: e.target.value || undefined })}><option value="">Owner: All</option>{data.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <select className="btn" aria-label="Branch" value={f.branch ?? ""} onChange={(e) => setF({ ...f, branch: e.target.value || undefined })}><option value="">Branch: All</option><option value="br-dhk">Dhaka</option><option value="br-ctg">Chattogram</option></select>
          <select className="btn" aria-label="Date" value={f.days ?? ""} onChange={(e) => setF({ ...f, days: e.target.value ? Number(e.target.value) : undefined })}><option value="">Date: Any time</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select>
        </div>
        <div className="scroll">
          <table className="tbl" style={{ minWidth: 820 }}>
            <thead><tr><th>No.</th><th>Customer</th><th>Version</th><th className="num">Amount (BDT)</th><th>Owner</th><th>Status</th><th>Valid until</th><th>Sent</th><th>Opened</th></tr></thead>
            <tbody>
              {data.rows.map((q) => (
                <tr key={q.id}>
                  <td><Link className="lnk" to="/admin/crm/quotations/$id" params={{ id: q.id }}><b>{q.number}</b></Link></td>
                  <td>{q.customer}</td><td>v{q.version}</td><td className="num">{formatLakh(q.total)}</td><td>{q.owner}</td>
                  <td><span className={`b ${quoteTone(q.status)}`}>{q.status}</span></td>
                  <td>{dayMon(q.valid_until)}</td><td>{q.sent_at ? dayMon(q.sent_at) : "—"}</td><td>{q.opened_at ? <span className="b b-ok">{dayMon(q.opened_at)}</span> : "—"}</td>
                </tr>
              ))}
              {!data.rows.length && <tr><td colSpan={9} className="muted" style={{ textAlign: "center", padding: 24 }}>No quotations match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {add && <NewQuoteDialog onClose={() => setAdd(false)} />}
      <Benefit title="Professional quotes in minutes, not hours" items={[["Catalog and prices ready", "No re-typing items for every customer."], ["Brand options", "Offer alternatives by price and availability."], ["Discount control", "Manager approval protects your margin."], ["Know when to follow up", "See if the customer opened the quotation."]]} />
    </>
  );
}

function NewQuoteDialog({ onClose }: { onClose: () => void }) {
  const { data } = useSuspenseQuery({ queryKey: ["crm", "survey-options"], queryFn: () => api.surveys.options() });
  const [c, setC] = useState("");
  const navigate = useNavigate();
  async function go() {
    try { const r = await api.quotations.create({ customer_id: c }); await navigate({ to: "/admin/crm/quotations/$id", params: { id: r.id } }); } catch (e) { err(e); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New quotation</DialogTitle><DialogDescription>Choose the customer. You add items on the next screen.</DialogDescription></DialogHeader>
        <div className="fld"><label htmlFor="nq-c">Customer</label><select id="nq-c" className="in" value={c} onChange={(e) => setC(e.target.value)}><option value="">Choose customer</option>{data.customers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={!c} onClick={go}>Create draft</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
