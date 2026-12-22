import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, Link } from "@tanstack/react-router";
import { Wrench, ShieldCheck, RefreshCw, Package } from "lucide-react";
import { Steps, MoreToggle } from "@/components/common/Easy";
import { toast } from "sonner";
import { api } from "@/api";
import type { ServiceTicket, TicketStatus } from "@/api/mock/crm-ops";
import { formatLakh } from "@/lib/rules/money";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err, dayMon } from "@/components/inventory/shared";
import { Benefit } from "@/components/inventory/ProductsPage";

const STATUSES: TicketStatus[] = ["Open", "In progress", "Waiting parts", "Resolved", "Closed"];
const dueText = (d: number) => (d < 0 ? `Overdue ${-d} days` : d === 0 ? "Today" : `In ${d} days`);

export function ServicePage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery({ queryKey: ["crm", "service"], queryFn: () => api.service.overview() });
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<"next" | "over">("next");
  const [ticket, setTicket] = useState<Partial<ServiceTicket> | null>(null);
  const [amc, setAmc] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["crm"] });
  const rem = data.reminders.filter((r) => (tab === "over" ? r.days < 0 : r.days >= 0));
  async function quote(id: string) { try { const r = await api.service.quoteFromReminder({ equipment_id: id }); await navigate({ to: "/admin/crm/quotations/$id", params: { id: r.id } }); } catch (e) { err(e); } }
  async function renew(id: string) { try { await api.service.renewAmc({ id }); toast.success("Contract renewed for one year"); await refresh(); } catch (e) { err(e); } }
  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">08 · Service, AMC &amp; Reminders</div><h1>Service and yearly contracts</h1><p>Remind customers to change filters and membranes, renew their yearly service contract (AMC) and keep track of service jobs.</p></div>
        {data.can_edit && <div className="acts"><button className="btn" type="button" onClick={() => setAmc(true)}>+ New yearly contract</button><button className="btn pri" type="button" onClick={() => setTicket({ priority: "Normal", status: "Open" })}>+ New service job</button></div>}
      </div>
      <section className="g4">
        <div className="card kpi"><div className="l">Open service jobs<span className="ico t-red"><Wrench className="i" /></span></div><div className="v">{data.kpi.open}</div><div className="d">{data.kpi.high} high priority</div></div>
        <div className="card kpi"><div className="l">Yearly contracts running<span className="ico t-navy"><ShieldCheck className="i" /></span></div><div className="v">{data.kpi.active_amc}</div></div>
        <div className="card kpi"><div className="l">Contracts to renew (30 days)<span className="ico t-warn"><RefreshCw className="i" /></span></div><div className="v">{data.kpi.renewals}</div></div>
        <div className="card kpi"><div className="l">Parts to change (30 days)<span className="ico t-teal"><Package className="i" /></span></div><div className="v">{data.kpi.consumables}</div><div className="d">Possible repeat sales</div></div>
      </section>
      <Steps items={["See what is due this month", "Make a quotation in one click", "Renew the contract or log a service job"]} />
      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Parts to change (filters, membranes, resin)</h3><div className="tabs"><button type="button" className={`tab${tab === "next" ? " on" : ""}`} onClick={() => setTab("next")}>Next 30 days</button><button type="button" className={`tab${tab === "over" ? " on" : ""}`} onClick={() => setTab("over")}>Overdue</button></div></div>
          <div className="scroll">
            <table className="tbl" style={{ minWidth: 640 }}>
              <thead><tr><th>Customer</th><th>Item</th><th>Last changed</th><th>Due</th><th>Action</th></tr></thead>
              <tbody>
                {rem.map((r) => <tr key={r.id}><td><Link className="lnk" to="/admin/crm/customers/$id" params={{ id: r.customer_id }}><b>{r.customer}</b></Link><br /><small className="muted">{r.system}</small></td><td>{r.item}</td><td>{r.last}</td><td><span className={`b ${r.days < 0 ? "b-red" : r.days <= 14 ? "b-warn" : "b-gray"}`}>{dueText(r.days)}</span></td><td>{data.can_quote ? <button className="btn" type="button" onClick={() => quote(r.id)}>Create quote</button> : "—"}</td></tr>)}
                {!rem.length && <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 20 }}>Nothing {tab === "over" ? "overdue" : "due in the next 30 days"}.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack narrow">
          <div className="card">
            <div className="ch"><h3>Contracts to renew</h3></div>
            <ul className="rows">{data.renewals.map((a) => <li key={a.id}><div className="g"><b>{a.customer}</b><small>{a.days < 0 ? `Expired ${-a.days} days ago` : `Expires in ${a.days} days`} · BDT {formatLakh(a.value)}</small></div>{data.can_edit ? <button className="btn" type="button" onClick={() => renew(a.id)}>Renew</button> : <span className="b b-warn">Due</span>}</li>)}{!data.renewals.length && <li className="muted">No renewals in 30 days.</li>}</ul>
          </div>
          <div className="card">
            <div className="ch"><h3>Open service jobs</h3></div>
            <ul className="rows">{data.tickets.filter((t) => !["Resolved", "Closed"].includes(t.status)).map((t) => <li key={t.id}><div className="g"><button type="button" className="lnk" disabled={!data.can_edit} onClick={() => setTicket(t)}><b>{t.issue}</b></button><small>{t.number} · {t.customer} · {t.engineer} · {t.status}</small></div><span className={`b ${t.priority === "High" ? "b-red" : "b-gray"}`}>{t.priority}</span></li>)}{!data.kpi.open && <li className="muted">No open tickets.</li>}</ul>
          </div>
        </div>
      </section>
      <MoreToggle more={more} onToggle={() => setMore((m) => !m)} simple="Simple view: what is due now. The full list of yearly contracts is under more options." />
      <div className={more ? "show-adv" : "hide-adv"}><div className="card adv">
        <div className="ch"><h3>All yearly contracts</h3></div>
        <div className="scroll"><table className="tbl" style={{ minWidth: 600 }}><thead><tr><th>Customer</th><th>Equipment</th><th>Period</th><th>Visits / year</th><th className="num">Amount</th><th>Status</th></tr></thead>
          <tbody>{data.contracts.map((a) => <tr key={a.id}><td>{a.customer}</td><td>{a.equipment ?? a.title}</td><td>{a.starts_on ? dayMon(a.starts_on) : "—"} – {dayMon(a.ends_on)}</td><td>{a.visits ?? "—"}</td><td className="num">{formatLakh(a.value)}</td><td><span className={`b ${a.status === "Draft" ? "b-gray" : a.days < 0 ? "b-red" : "b-ok"}`}>{a.status === "Draft" ? "Draft" : a.days < 0 ? "Expired" : "Active"}</span></td></tr>)}</tbody></table></div>
      </div></div>
      <Benefit title="Repeat income on autopilot" items={[["Never miss a change", "Membranes, cartridges and resin are tracked by date."], ["One-click quote", "Reminders become quotations."], ["Renewals ahead", "AMC contracts flagged 30 days early."], ["Faster service", "Tickets with priority and engineer."]]} />
      {ticket && <TicketDialog t={ticket} data={data} onClose={() => setTicket(null)} onDone={refresh} />}
      {amc && <AmcDialog data={data} onClose={() => setAmc(false)} onDone={refresh} />}
    </>
  );
}

type Opts = { customers: { id: string; name: string }[]; engineers: { id: string; name: string }[]; equipment: { id: string; customer_id: string; name: string }[] };
function TicketDialog({ t, data, onClose, onDone }: { t: Partial<ServiceTicket>; data: Opts; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [f, setF] = useState({ customer_id: t.customer_id ?? "", equipment: t.equipment ?? "", issue: t.issue ?? "", priority: t.priority ?? "Normal", engineer_id: t.engineer_id ?? data.engineers[0]?.id ?? "", status: t.status ?? "Open", notes: t.notes ?? "" });
  const [parts, setParts] = useState(t.parts ?? []);
  const [photos, setPhotos] = useState<string[]>(t.photos ?? []);
  const [pq, setPq] = useState("");
  const [products, setProducts] = useState<{ id: string; name: string }[]>([]);
  async function search(v: string) { setPq(v); if (v.length > 1) setProducts((await api.products.list({ q: v })).slice(0, 6)); else setProducts([]); }
  async function save() {
    try { const r = await api.service.saveTicket({ id: t.id, ...f, parts, photos }); toast.success(`${r.number} saved`); await onDone(); onClose(); } catch (e) { err(e); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={{ maxWidth: 640 }}>
        <DialogHeader><DialogTitle>{t.number ? `Ticket ${t.number}` : "New service ticket"}</DialogTitle><DialogDescription>The assigned engineer gets a visit task.</DialogDescription></DialogHeader>
        <div className="frm">
          <div className="fld"><label htmlFor="tc">Customer</label><select id="tc" className="in" value={f.customer_id} onChange={(e) => setF({ ...f, customer_id: e.target.value })}><option value="">Choose</option>{data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="fld"><label htmlFor="te">Equipment</label><input id="te" className="in" list="tk-eq" value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} /><datalist id="tk-eq">{data.equipment.filter((x) => x.customer_id === f.customer_id).map((x) => <option key={x.id} value={x.name} />)}</datalist></div>
          <div className="fld"><label htmlFor="tp">Priority</label><select id="tp" className="in" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as ServiceTicket["priority"] })}>{["High", "Normal", "Low"].map((x) => <option key={x}>{x}</option>)}</select></div>
          <div className="fld"><label htmlFor="tg">Assigned engineer</label><select id="tg" className="in" value={f.engineer_id} onChange={(e) => setF({ ...f, engineer_id: e.target.value })}>{data.engineers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div className="fld"><label htmlFor="ts">Status</label><select id="ts" className="in" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as TicketStatus })}>{STATUSES.map((x) => <option key={x}>{x}</option>)}</select></div>
          <div className="fld"><label htmlFor="tph">Photos</label><input id="tph" className="in" type="file" accept="image/*" onChange={async (e) => { const fl = e.target.files?.[0]; if (!fl) return; try { const m = await api.media.upload(fl, { bucket: "documents" }); setPhotos([...photos, m.url ?? ""]); toast.success("Photo added"); } catch (x) { err(x); } }} /><small className="muted">{photos.length} attached</small></div>
        </div>
        <div className="fld"><label htmlFor="ti">Issue</label><input id="ti" className="in" value={f.issue} onChange={(e) => setF({ ...f, issue: e.target.value })} /></div>
        <div className="fld"><label htmlFor="tn">Resolution notes</label><textarea id="tn" className="in" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <div className="fld"><label htmlFor="tpq">Parts used (from inventory)</label><input id="tpq" className="in" placeholder="Search product" value={pq} onChange={(e) => void search(e.target.value)} />
          {products.length > 0 && <ul className="rows">{products.map((p) => <li key={p.id}><span>{p.name}</span><button className="lnk" type="button" onClick={() => { setParts([...parts, { product_id: p.id, name: p.name, qty: 1 }]); setProducts([]); setPq(""); }}>Add</button></li>)}</ul>}
          <ul className="rows">{parts.map((p, i) => <li key={i}><span>{p.name}</span><div className="row"><input className="in num" type="number" min={1} aria-label={`Qty ${p.name}`} style={{ width: 70 }} value={p.qty} onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} /><button className="lnk" type="button" onClick={() => setParts(parts.filter((_, j) => j !== i))}>Remove</button></div></li>)}</ul></div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" onClick={save}>Save ticket</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AmcDialog({ data, onClose, onDone }: { data: Opts; onClose: () => void; onDone: () => Promise<unknown> }) {
  const d = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const [f, setF] = useState({ customer_id: "", equipment: "", starts_on: d(0), ends_on: d(365), visits: 4, value: 0, renew_days: 30, terms_url: "" });
  async function save() { try { await api.service.createAmc({ ...f, starts_on: new Date(f.starts_on).toISOString(), ends_on: new Date(f.ends_on).toISOString() }); toast.success("AMC contract created with a renewal reminder"); await onDone(); onClose(); } catch (e) { err(e); } }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New AMC contract</DialogTitle><DialogDescription>A renewal task is created before the end date.</DialogDescription></DialogHeader>
        <div className="frm">
          <div className="fld"><label htmlFor="ac">Customer</label><select id="ac" className="in" value={f.customer_id} onChange={(e) => setF({ ...f, customer_id: e.target.value })}><option value="">Choose</option>{data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="fld"><label htmlFor="ae">Equipment</label><input id="ae" className="in" value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} /></div>
          <div className="fld"><label htmlFor="as">Start</label><input id="as" type="date" className="in" value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></div>
          <div className="fld"><label htmlFor="aend">End</label><input id="aend" type="date" className="in" value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></div>
          <div className="fld"><label htmlFor="av">Visits per year</label><input id="av" type="number" min={1} className="in" value={f.visits} onChange={(e) => setF({ ...f, visits: Number(e.target.value) })} /></div>
          <div className="fld"><label htmlFor="aa">Amount (BDT)</label><input id="aa" type="number" min={0} className="in" value={f.value || ""} onChange={(e) => setF({ ...f, value: Number(e.target.value) })} /></div>
          <div className="fld"><label htmlFor="ar">Renewal reminder (days before)</label><input id="ar" type="number" min={1} className="in" value={f.renew_days} onChange={(e) => setF({ ...f, renew_days: Number(e.target.value) })} /></div>
          <div className="fld"><label htmlFor="at">Terms file</label><input id="at" type="file" className="in" onChange={async (e) => { const fl = e.target.files?.[0]; if (!fl) return; try { const m = await api.media.upload(fl, { bucket: "documents" }); setF((x) => ({ ...x, terms_url: m.url ?? "" })); } catch (x) { err(x); } }} /></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" onClick={save}>Create contract</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
