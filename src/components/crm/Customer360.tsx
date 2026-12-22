import { useRef, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Phone, FileText, MapPin, MessageCircle, Layers, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { lakhCr } from "@/lib/rules/crm";
import { formatLakh } from "@/lib/rules/money";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "@/components/inventory/ProductsPage";
import { err, initials } from "@/components/inventory/shared";
import { telHref, waHref, when, LogActivityDialog } from "./common";

const TABS = ["Activity", "Quotations", "Projects", "Invoices", "Contacts", "Equipment", "Documents"] as const;
const TAB_LABEL: Record<(typeof TABS)[number], string> = { Activity: "What happened", Quotations: "Quotes", Projects: "Projects", Invoices: "Bills", Contacts: "People", Equipment: "Machines", Documents: "Files" };
const ICON: Record<string, [typeof Phone, string]> = { call: [Phone, "t-teal"], email: [FileText, "t-navy"], visit: [MapPin, "t-ok"], whatsapp: [MessageCircle, "t-warn"], system: [Layers, "t-red"], note: [StickyNote, "t-navy"], meeting: [MapPin, "t-ok"] };
export const customerOptions = (id: string) => ({ queryKey: ["crm", "customer", id], queryFn: () => api.customers.get({ id }) });

export function Customer360({ id }: { id: string }) {
  const client = useQueryClient();
  const { data: c } = useSuspenseQuery(customerOptions(id));
  const [tab, setTab] = useState<(typeof TABS)[number]>("Activity");
  const [log, setLog] = useState(false);
  const [contact, setContact] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["crm"] });
  const primary = c.contacts.find((x) => x.is_primary)?.phone ?? c.phone;
  const openQ = c.quotations.find((q) => q.status === "Sent");
  const proj = c.active_projects[0];
  const show = (t: (typeof TABS)[number]) => tab === "Activity" || tab === t;
  const call = telHref(primary), wa = waHref(primary);

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">04 · Customers &amp; Contacts</div><h1>{c.name}</h1><p>Everything about this customer in one place: what happened, quotes, projects, machines and bills.</p></div>
        <div className="acts">
          {call ? <a className="btn" href={call}>Call</a> : <button className="btn" type="button" onClick={() => toast.info("Add a phone number to call.")}>Call</button>}
          {wa ? <a className="btn" href={wa} target="_blank" rel="noreferrer">WhatsApp</a> : <button className="btn" type="button" onClick={() => toast.info("Add a WhatsApp number first.")}>WhatsApp</button>}
          {c.can_edit && <button className="btn" type="button" onClick={() => setLog(true)}>+ Log call / visit</button>}
          {c.can_edit && <Link className="btn pri" to="/admin/crm/quotations">+ New quotation</Link>}
        </div>
      </div>
      <div className="row">
        <span className="b b-navy">{c.industry}</span><span className="b b-teal">{c.branch_name} branch</span>
        <span className={`b ${c.status === "Active" ? "b-ok" : "b-gray"}`}>{c.status} customer</span>
        {c.amc === "Active" && <span className="b b-warn">Yearly service contract active</span>}
        <span className="muted">Account owner: {c.owner_name.replace(/^(\S+) (\S).*$/, "$1 $2.")}</span>
      </div>

      <section className="g4">
        <div className="card kpi"><div className="l">Total business</div><div className="v">BDT {lakhCr(c.lifetime)}</div></div>
        <div className="card kpi"><div className="l">Waiting quotes</div><div className="v">{c.open_quotes}</div>{openQ && <div className="d">{openQ.number} · v{openQ.version}</div>}</div>
        <div className="card kpi"><div className="l">Running projects</div><div className="v">{c.active_projects.length}</div>{proj && <div className="d">{proj.stage} stage</div>}</div>
        <div className="card kpi"><div className="l">Next service visit</div><div className="v" style={{ fontSize: c.next_service ? undefined : 28 }}>{c.next_service ? `${c.next_service.days} days` : "None"}</div>{c.next_service && <div className="d">{c.next_service.title}</div>}</div>
      </section>

      <div className="tabs" role="tablist" style={{ flexWrap: "wrap" }}>{TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>)}</div>

      <section className="split">
        <div className="stack wide">
          {tab === "Activity" && (
            <div className="card">
              <div className="ch"><h3>What happened</h3><button className="btn" type="button" onClick={() => setLog(true)}>+ Log activity</button></div>
              <ul className="tl">
                {c.activities.map((a) => { const [Ic, tone] = ICON[a.type ?? "note"] ?? ICON["note"]!; return <li key={a.id}><div className={`pt ${tone}`}><Ic className="i" /></div><div><b>{a.title}</b><small>{when(a.occurred_at)}{a.outcome ? ` · ${a.outcome}` : ` · ${a.by}`}</small>{a.body && <p className="muted" style={{ marginTop: 4 }}>{a.body}</p>}</div></li>; })}
                {!c.activities.length && <li className="muted">No activity yet. Log the first call or visit.</li>}
              </ul>
            </div>
          )}
          {tab === "Quotations" && (
            <div className="card"><div className="ch"><h3>Quotations</h3></div>
              <table className="tbl tight"><thead><tr><th>Number</th><th>Version</th><th>Date</th><th className="num">Total</th><th>Status</th></tr></thead>
                <tbody>{c.quotations.map((q) => <tr key={q.id}><td><b>{q.number}</b></td><td>v{q.version}</td><td>{when(q.at)}</td><td className="num">{formatLakh(q.total)}</td><td><span className={`b ${q.status === "Sent" ? "b-warn" : "b-ok"}`}>{q.status}</span></td></tr>)}
                  {!c.quotations.length && <tr><td colSpan={5} className="muted">No quotations yet.</td></tr>}</tbody></table></div>
          )}
          {tab === "Projects" && (
            <div className="card"><div className="ch"><h3>Projects</h3><Link className="lnk" to="/admin/crm/projects">All projects</Link></div>
              <ul className="rows">{c.projects.map((p) => <li key={p.id}><div className="g"><b>{p.number} · {p.name}</b></div><span className="b b-teal">{p.stage}</span></li>)}{!c.projects.length && <li className="muted">No projects yet.</li>}</ul></div>
          )}
          {tab === "Invoices" && (
            <div className="card"><div className="ch"><h3>Bills</h3><span className="muted">Made at the counter or from orders</span></div>
              <table className="tbl tight"><thead><tr><th>Invoice</th><th>Date</th><th className="num">Total</th><th className="num">Due</th></tr></thead>
                <tbody>{c.invoices.map((i) => <tr key={i.id}><td><b>{i.number}</b></td><td>{new Date(i.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</td><td className="num">{formatLakh(i.total)}</td><td className="num">{i.due ? <span className="b b-warn">{formatLakh(i.due)}</span> : 0}</td></tr>)}
                  {!c.invoices.length && <tr><td colSpan={4} className="muted">No invoices yet.</td></tr>}</tbody></table></div>
          )}
          {(tab === "Contacts" || tab === "Equipment" || tab === "Documents") && <p className="muted">Shown on the right.</p>}
        </div>
        <div className="stack narrow">
          {show("Contacts") && (
            <div className="card">
              <div className="ch"><h3>People to contact</h3>{c.can_edit && <button className="lnk" type="button" onClick={() => setContact(true)}>Add</button>}</div>
              <ul className="rows">{c.contacts.map((p, i) => <li key={p.id}><div className="who"><div className={`av ${["", "r", "t"][i % 3]}`}>{initials(p.name)}</div><div><b>{p.name}</b><small>{p.title}{p.is_primary ? " · Primary" : ""}</small></div></div></li>)}
                {!c.contacts.length && <li className="muted">No contacts yet.</li>}</ul>
            </div>
          )}
          {show("Equipment") && (
            <div className="card">
              <div className="ch"><h3>Machines installed</h3></div>
              <ul className="rows">{c.equipment.map((e) => <li key={e.id}><div className="g"><b>{e.name}</b><small>{e.status.days !== undefined ? (e.status.days < 0 ? `${e.task_title ?? "Service"} overdue by ${-e.status.days} days` : e.status.label === "Due" ? `${e.task_title ?? "Replacement"} due in ${e.status.days} days` : e.note) : e.note}</small></div>
                <span className={`b ${e.status.label === "OK" ? "b-ok" : e.status.label === "Planned" ? "b-gray" : e.status.label === "Due" ? "b-warn" : "b-red"}`}>{e.status.label}</span></li>)}
                {!c.equipment.length && <li className="muted">No equipment recorded.</li>}</ul>
            </div>
          )}
          {show("Documents") && <Documents id={c.id} docs={c.documents} canEdit={c.can_edit} onDone={refresh} />}
        </div>
      </section>

      <Benefit title="Know every customer completely" items={[["Full history in one place", "Anyone in the team can continue the conversation."], ["Staff-proof records", "History stays even when a salesperson leaves."], ["Installed equipment list", "Know exactly which spare parts each client will need."], ["Upsell with confidence", "See lifetime value and past purchases before every call."]]} />

      {log && <LogActivityDialog entity="customer" id={c.id} onClose={() => setLog(false)} onDone={refresh} />}
      {contact && <ContactDialog id={c.id} onClose={() => setContact(false)} onDone={refresh} />}
    </>
  );
}

function Documents({ id, docs, canEdit, onDone }: { id: string; docs: { id: string; name: string; at: string; url?: string | undefined }[]; canEdit: boolean; onDone: () => Promise<unknown> }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  async function up(files?: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setBusy(true);
    try { const m = await api.media.upload(f, { bucket: "documents" }); await api.customers.addDocument({ customer_id: id, name: f.name, url: m.url }); toast.success(`${f.name} uploaded`); await onDone(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <div className="card" onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (canEdit) void up(e.dataTransfer.files); }} style={{ outline: over ? "2px dashed var(--navy)" : undefined }}>
      <div className="ch"><h3>Documents</h3>{canEdit && <button className="lnk" type="button" disabled={busy} onClick={() => ref.current?.click()}>{busy ? "Uploading…" : "Upload"}</button>}</div>
      <input ref={ref} type="file" accept="application/pdf" hidden onChange={(e) => up(e.target.files)} />
      <ul className="rows">{docs.map((d) => <li key={d.id}><div className="g"><b>{d.name}</b><small>{when(d.at)}</small></div></li>)}{!docs.length && <li className="muted">No documents yet.</li>}</ul>
      {canEdit && <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>Drag a PDF here to upload.</p>}
    </div>
  );
}

function ContactDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [v, setV] = useState({ name: "", title: "", phone: "", email: "" });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  async function save() { try { await api.customers.addContact({ customer_id: id, ...v }); toast.success("Contact added"); await onDone(); onClose(); } catch (e) { err(e); } }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add contact</DialogTitle></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="ac-n">Name</label><input id="ac-n" className="in" value={v.name} onChange={set("name")} /></div><div className="fld" style={{ flex: 1 }}><label htmlFor="ac-t">Role</label><input id="ac-t" className="in" value={v.title} onChange={set("title")} placeholder="e.g. Purchase Officer" /></div></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="ac-p">Phone</label><input id="ac-p" className="in" type="tel" value={v.phone} onChange={set("phone")} /></div><div className="fld" style={{ flex: 1 }}><label htmlFor="ac-e">Email</label><input id="ac-e" className="in" type="email" value={v.email} onChange={set("email")} /></div></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" onClick={save}>Save contact</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
