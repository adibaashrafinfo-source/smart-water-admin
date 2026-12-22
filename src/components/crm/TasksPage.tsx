import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api";
import { mergeTemplate } from "@/lib/rules/quotes";
import { useAuth } from "@/hooks/useAuth";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { Benefit } from "@/components/inventory/ProductsPage";
import { waHref } from "./common";

const DAY = 86400000;
const OUTCOMES = ["Interested, send quote", "Call back later", "Not interested"];
const TYPES = ["Call", "Visit", "Email", "Meeting", "Other"] as const;
const hm = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function TasksPage() {
  const qc = useQueryClient();
  const { roles } = useAuth();
  const team = roles?.some((r) => r === "admin" || r === "sales_manager");
  const { data: tasks } = useSuspenseQuery({ queryKey: ["crm", "tasks", "open"], queryFn: () => api.tasks.list({ status: "Open" }) });
  const { data: opts } = useSuspenseQuery({ queryKey: ["crm", "survey-options"], queryFn: () => api.surveys.options() });
  const { data: master } = useSuspenseQuery({ queryKey: ["crm", "master"], queryFn: () => api.settings.master() });
  const [view, setView] = useState<"week" | "list">("week");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [add, setAdd] = useState(false);
  const [tpl, setTpl] = useState<{ name: string; text: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["crm"] });
  const now = new Date(); const today = new Date(now.toDateString());
  const sunday = new Date(today.getTime() - today.getDay() * DAY);
  const days = Array.from({ length: 5 }, (_, i) => new Date(sunday.getTime() + i * DAY)); // Sun–Thu, Bangladesh week
  const overdue = tasks.filter((t) => new Date(t.due_at) < today);
  const list = overdueOnly ? overdue : tasks;
  const done = async (id: string) => { try { await api.tasks.update({ id, status: "Done" }); toast.success("Task done"); await refresh(); } catch (e) { err(e); } };
  const label = (t: (typeof tasks)[number]) => `${t.type ?? "Task"}: ${t.customer ?? t.lead ?? t.title}`;

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">09 · Tasks &amp; Follow-ups</div><h1>This week</h1><p>Calls, visits and follow-ups for you{team ? " and your team" : ""}. Overdue items are shown first.</p></div>
        <div className="acts">
          <div className="tabs"><button type="button" className={`tab${view === "week" ? " on" : ""}`} onClick={() => setView("week")}>Week</button><button type="button" className={`tab${view === "list" ? " on" : ""}`} onClick={() => setView("list")}>List</button></div>
          <button type="button" className={`btn${overdueOnly ? " pri" : ""}`} onClick={() => { setOverdueOnly(!overdueOnly); setView("list"); }}>Overdue ({overdue.length})</button>
          {team && <span className="b b-navy">My team</span>}
          <button className="btn pri" type="button" onClick={() => setAdd(true)}>+ New task</button>
        </div>
      </div>
      {view === "week" ? (
        <section className="week" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,170px),1fr))" }}>
          {days.map((d) => { const isToday = d.getTime() === today.getTime(); const items = tasks.filter((t) => new Date(new Date(t.due_at).toDateString()).getTime() === d.getTime()); return (
            <div key={d.toISOString()} className={`day${isToday ? " today" : ""}`}>
              <h4>{d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", "")}{isToday && <span className="b b-red">Today</span>}</h4>
              {items.map((t) => <div key={t.id} className="tk"><b>{label(t)}</b><small>{hm(t.due_at)} · {t.title}{team ? ` · ${t.assignee}` : ""}</small><button type="button" className="lnk" style={{ alignSelf: "flex-start", fontSize: 12 }} onClick={() => done(t.id)}>Mark done</button></div>)}
              {!items.length && <small className="muted">No tasks</small>}
            </div>
          ); })}
        </section>
      ) : (
        <div className="card"><div className="scroll"><table className="tbl" style={{ minWidth: 600 }}><thead><tr><th>Task</th><th>Linked to</th><th>Due</th><th>Assignee</th><th /></tr></thead>
          <tbody>{list.map((t) => <tr key={t.id}><td><b>{t.title}</b><br /><small className="muted">{t.type}</small></td><td>{t.customer ?? t.lead ?? "—"}</td><td><span className={`b ${new Date(t.due_at) < today ? "b-red" : "b-gray"}`}>{new Date(t.due_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} {hm(t.due_at)}</span></td><td>{t.assignee}</td><td><button className="btn" type="button" onClick={() => done(t.id)}>Done</button></td></tr>)}
            {!list.length && <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 20 }}>Nothing here. Well done.</td></tr>}</tbody></table></div></div>
      )}
      <section className="split">
        <div className="stack wide">
          <div className="card">
            <div className="ch"><h3>Overdue</h3><span className="b b-red">{overdue.length}</span></div>
            <ul className="rows">{overdue.map((t) => { const d = Math.round((today.getTime() - new Date(new Date(t.due_at).toDateString()).getTime()) / DAY); return <li key={t.id}><div className="g"><b>{t.title}</b><small>Due {d === 1 ? "yesterday" : `${d} days ago`} · {t.assignee}</small></div><button className="btn" type="button" onClick={() => done(t.id)}>Done</button></li>; })}{!overdue.length && <li className="muted">Nothing overdue.</li>}</ul>
          </div>
          <div className="card">
            <div className="ch"><h3>Message templates</h3></div>
            <ul className="rows">{master.crm.message_templates.map((m) => <li key={m.name}><div className="g"><b>{m.name}</b><small>{m.channels}</small></div><button className="btn" type="button" onClick={() => setTpl(m)}>Use</button></li>)}</ul>
            <p className="muted" style={{ marginTop: 8 }}>SMS sending arrives in Phase 2; WhatsApp and email open on your device.</p>
          </div>
        </div>
        <div className="narrow"><LogCall customers={opts.customers} onDone={refresh} /></div>
      </section>
      <Benefit title="No customer forgotten" items={[["One list", "Every call and visit in one place."], ["Overdue first", "Late follow-ups are impossible to miss."], ["Log in seconds", "Each call sets the next reminder."], ["Templates", "Consistent messages with one tap."]]} />
      {add && <NewTask customers={opts.customers} onClose={() => setAdd(false)} onDone={refresh} />}
      {tpl && <UseTemplate tpl={tpl} customers={opts.customers} onClose={() => setTpl(null)} />}
    </>
  );
}

function LogCall({ customers, onDone }: { customers: { id: string; name: string }[]; onDone: () => Promise<unknown> }) {
  const [c, setC] = useState(""); const [o, setO] = useState(OUTCOMES[0]!); const [n, setN] = useState("");
  const [d, setD] = useState(() => new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!c) { toast.error("Choose the customer."); return; }
    setBusy(true);
    try {
      await api.activities.log({ entity: "customer", entity_id: c, type: "call", title: `Call · ${o}`, note: n || o, ...(o !== "Not interested" ? { next_task: { title: o === "Interested, send quote" ? "Send quotation" : "Call back", due_at: new Date(`${d}T10:00`).toISOString(), type: "Call" as const } } : {}) });
      toast.success(o === "Not interested" ? "Call logged" : "Call logged and reminder set"); setN(""); await onDone();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <div className="card">
      <div className="ch"><h3>Log a call</h3></div>
      <div className="stack" style={{ gap: 12 }}>
        <div className="fld"><label htmlFor="lc-c">Customer</label><select id="lc-c" className="in" value={c} onChange={(e) => setC(e.target.value)}><option value="">Choose</option>{customers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div className="fld"><label htmlFor="lc-o">Outcome</label><select id="lc-o" className="in" value={o} onChange={(e) => setO(e.target.value)}>{OUTCOMES.map((x) => <option key={x}>{x}</option>)}</select></div>
        <div className="fld"><label htmlFor="lc-n">Notes</label><textarea id="lc-n" className="in" value={n} onChange={(e) => setN(e.target.value)} /></div>
        <div className="fld"><label htmlFor="lc-d">Next follow-up date</label><input id="lc-d" type="date" className="in" value={d} disabled={o === "Not interested"} onChange={(e) => setD(e.target.value)} /></div>
        <button className="btn pri" type="button" disabled={busy} onClick={save}>Save and set reminder</button>
      </div>
    </div>
  );
}

function NewTask({ customers, onClose, onDone }: { customers: { id: string; name: string }[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [f, setF] = useState({ title: "", type: "Call" as (typeof TYPES)[number], due: new Date(Date.now() + DAY).toISOString().slice(0, 10), time: "10:00", customer_id: "", note: "" });
  async function save() { try { await api.tasks.create({ title: f.title, type: f.type, due_at: new Date(`${f.due}T${f.time}`).toISOString(), ...(f.customer_id ? { customer_id: f.customer_id } : {}), ...(f.note ? { note: f.note } : {}) }); toast.success("Task added"); await onDone(); onClose(); } catch (e) { err(e); } }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New task</DialogTitle><DialogDescription>Assigned to you.</DialogDescription></DialogHeader>
        <div className="frm">
          <div className="fld"><label htmlFor="nt-t">Title</label><input id="nt-t" className="in" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div className="fld"><label htmlFor="nt-y">Type</label><select id="nt-y" className="in" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as (typeof TYPES)[number] })}>{TYPES.map((x) => <option key={x}>{x}</option>)}</select></div>
          <div className="fld"><label htmlFor="nt-d">Due date</label><input id="nt-d" type="date" className="in" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></div>
          <div className="fld"><label htmlFor="nt-h">Time</label><input id="nt-h" type="time" className="in" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
          <div className="fld"><label htmlFor="nt-c">Linked customer</label><select id="nt-c" className="in" value={f.customer_id} onChange={(e) => setF({ ...f, customer_id: e.target.value })}><option value="">None</option>{customers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        </div>
        <div className="fld"><label htmlFor="nt-n">Notes</label><textarea id="nt-n" className="in" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" onClick={save}>Add task</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UseTemplate({ tpl, customers, onClose }: { tpl: { name: string; text: string }; customers: { id: string; name: string }[]; onClose: () => void }) {
  const [c, setC] = useState(customers[0]?.id ?? ""); const [qn, setQn] = useState("");
  const name = customers.find((x) => x.id === c)?.name;
  const text = mergeTemplate(tpl.text, { customer: name, quotation_no: qn || undefined, link: "" });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{tpl.name}</DialogTitle><DialogDescription>Merge fields are filled in for you.</DialogDescription></DialogHeader>
        <div className="frm"><div className="fld"><label htmlFor="ut-c">Customer</label><select id="ut-c" className="in" value={c} onChange={(e) => setC(e.target.value)}>{customers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div><div className="fld"><label htmlFor="ut-q">Quotation no.</label><input id="ut-q" className="in" value={qn} placeholder="QT-2026-0148" onChange={(e) => setQn(e.target.value)} /></div></div>
        <textarea className="in" rows={4} readOnly aria-label="Message" value={text} />
        <DialogFooter><a className="btn" href={`mailto:?subject=${encodeURIComponent(tpl.name)}&body=${encodeURIComponent(text)}`}>Email</a><a className="btn pri" target="_blank" rel="noreferrer" href={`${waHref(undefined) ?? "https://wa.me/"}?text=${encodeURIComponent(text)}`}>WhatsApp</a></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
