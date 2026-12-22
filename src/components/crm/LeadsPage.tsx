import { useMemo, useState } from "react";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, type DragEndEvent } from "@dnd-kit/core";
import { toast } from "sonner";
import { api } from "@/api";
import type { LeadView, LeadInput } from "@/api/mock/crm";
import { STAGES, LOST_REASONS, SOURCES, INTERESTS, lakhCr, type Stage } from "@/lib/rules/crm";
import { SideDrawer } from "@/components/admin/overlays";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err, initials } from "@/components/inventory/shared";
import { formatLakh } from "@/lib/rules/money";
import { stageTone, toneClass, telHref, waHref, when, LogActivityDialog } from "./common";

type Filters = { source?: string; product?: string; owner?: string };
const leadsOptions = (f: Filters) => ({ queryKey: ["crm", "leads", f], queryFn: () => api.leads.list(f) });
const AV = (s: string) => (s.charCodeAt(0) + s.charCodeAt(1)) % 2 ? "r" : "";

function Card({ l, onOpen }: { l: LeadView; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: l.id });
  return (
    <div ref={setNodeRef} className="deal" style={{ transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined, opacity: isDragging ? 0.7 : 1, cursor: "grab", zIndex: isDragging ? 5 : undefined, touchAction: "none" }} {...listeners} {...attributes} aria-label={`${l.company}, ${l.stage}. Press space to move.`}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === "Enter") onOpen(); else listeners?.["onKeyDown"]?.(e); }}>
      <b>{l.company}</b>
      {l.product_interest && <span className="b b-teal" style={{ alignSelf: "flex-start" }}>{l.product_interest}</span>}
      <div className="ft"><span>{l.source}</span><span className={`av sm ${AV(l.owner_short)}`} title={l.owner_name}>{initials(l.owner_name)}</span></div>
      <div className="ft"><span>{l.expected_value ? `BDT ${lakhCr(l.expected_value)}` : "Value not set"}</span>{l.stage === "Lost" ? <span className="b b-red">{l.lost_reason}</span> : l.stage === "Won" ? <span className="b b-ok">Won</span> : <span className={toneClass(l.chip.tone)}>{l.chip.text}</span>}</div>
    </div>
  );
}

function Column({ stage, count, value, children }: { stage: Stage; count: number; value: number; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <div ref={setNodeRef} className="col" style={{ outline: isOver ? "2px dashed var(--navy)" : undefined, minHeight: 120 }}>
      <div className="colh"><div><b>{stage}</b><small>BDT {lakhCr(value)}</small></div><span className="b b-gray">{count}</span></div>
      {children}
    </div>
  );
}

export function LeadsPage({ openId }: { openId?: string | undefined }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [f, setF] = useState<Filters>({});
  const { data } = useSuspenseQuery(leadsOptions(f));
  const [view, setView] = useState<"pipeline" | "list">("list");
  const [rows, setRows] = useState<LeadView[] | null>(null);
  const [lost, setLost] = useState<LeadView | null>(null);
  const [won, setWon] = useState<LeadView | null>(null);
  const [importOpen, setImportOpen] = useState(false);
    const list = rows ?? data.rows;
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const refresh = async () => { setRows(null); await client.invalidateQueries({ queryKey: ["crm"] }); };
  const setOpen = (id?: string) => navigate({ to: "/admin/crm/leads", search: id ? { lead: id } : {}, replace: true });

  async function move(l: LeadView, stage: Stage, reason?: string) {
    setRows(list.map((x) => (x.id === l.id ? { ...x, stage } : x)));
    try { await api.leads.moveStage({ id: l.id, stage, ...(reason ? { lost_reason: reason } : {}) }); toast.success(`${l.company} moved to ${stage}`); if (stage === "Won") setWon(l); } catch (e) { err(e); }
    await refresh();
  }
  function onDragEnd(e: DragEndEvent) {
    const l = list.find((x) => x.id === e.active.id);
    const to = e.over?.id as Stage | undefined;
    if (!l || !to || to === l.stage) return;
    if (to === "Lost") { setLost(l); return; }
    void move(l, to);
  }
  const cols = useMemo(() => STAGES.map((s) => { const items = list.filter((l) => l.stage === s); return { stage: s, items, value: items.reduce((a, l) => a + (l.expected_value ?? 0), 0) }; }), [list]);

  const sel = (key: keyof Filters, label: string, opts: { v: string; l: string }[]) => (
    <select className="btn" aria-label={label} value={f[key] ?? ""} onChange={(e) => { setRows(null); setF({ ...f, [key]: e.target.value || undefined }); }}>
      <option value="">{label}: All</option>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
    </select>
  );

  const [q, setQ] = useState("");
  const [stageF, setStageF] = useState<string>("open");
  const [addOpen, setAddOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const needle = q.trim().toLowerCase();
  const shown = list.filter((l) => {
    if (stageF === "open" ? l.stage === "Won" || l.stage === "Lost" : stageF !== "all" && l.stage !== stageF) return false;
    return !needle || [l.company, l.contact_person, l.phone, l.product_interest].some((x) => (x ?? "").toLowerCase().includes(needle));
  });
  const chips: [string, string, number][] = [["open", "Open leads", data.kpi.open], ...STAGES.filter((s) => s !== "Lost" && s !== "Won").map((s) => [s, s, list.filter((l) => l.stage === s).length] as [string, string, number]), ["Won", "Won", list.filter((l) => l.stage === "Won").length], ["Lost", "Lost", list.filter((l) => l.stage === "Lost").length]];

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">Leads &amp; Inquiries</div>
          <h1>Leads</h1>
          <p>People who asked about your products. Call them, then make a quotation.{data.exec_only ? " You see the leads assigned to you." : ""}</p>
        </div>
        <div className="acts"><button className="btn pri" type="button" onClick={() => setAddOpen(true)}>+ New lead</button></div>
      </div>

      <section className="card lead-bar">
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <input className="in" style={{ flex: "1 1 240px" }} type="search" placeholder="Search name, phone or product…" aria-label="Search leads" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="tabs" role="tablist">{(["list", "pipeline"] as const).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} className={`tab${view === v ? " on" : ""}`} onClick={() => setView(v)}>{v === "list" ? "List" : "Board"}</button>)}</div>
          <button className="btn" type="button" onClick={() => setShowFilters((x) => !x)}>{showFilters ? "Hide filters" : "More filters"}</button>
          <button className="btn" type="button" onClick={() => setImportOpen(true)}>Import Excel</button>
        </div>
        {showFilters && <div className="row" style={{ marginTop: 10 }}>
          {sel("source", "Source", data.filters.sources.map((s) => ({ v: s, l: s })))}
          {sel("product", "Product", data.filters.products.map((s) => ({ v: s, l: s })))}
          {!data.exec_only && sel("owner", "Owner", data.filters.owners.map((o) => ({ v: o.id, l: o.name })))}
        </div>}
        {view === "list" && <div className="lead-chips" role="tablist" aria-label="Show">{chips.map(([k, label, n]) => <button key={k} type="button" role="tab" aria-selected={stageF === k} className={`lchip${stageF === k ? " on" : ""}`} onClick={() => setStageF(k)}>{label}<b>{n}</b></button>)}</div>}
      </section>

      {view === "pipeline" ? (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <p className="muted" style={{ margin: "0 0 8px" }}>Drag a card to the next stage. Click a card to open it.</p>
          <section className="kan" aria-label="Pipeline board">
            {cols.map((c) => <Column key={c.stage} stage={c.stage} count={c.items.length} value={c.value}>{c.items.filter((l) => !needle || [l.company, l.contact_person, l.phone].some((x) => (x ?? "").toLowerCase().includes(needle))).map((l) => <Card key={l.id} l={l} onOpen={() => setOpen(l.id)} />)}</Column>)}
          </section>
        </DndContext>
      ) : (
        <section className="lead-list">
          {shown.map((l) => (
            <article key={l.id} className="lead-row" onClick={() => setOpen(l.id)}>
              <div className="lr-main">
                <b>{l.company}</b>
                <span className="muted">{[l.contact_person, l.phone].filter(Boolean).join(" · ") || "No contact yet"}</span>
                {l.product_interest && <span className="b b-teal">{l.product_interest}</span>}
              </div>
              <div className="lr-next">
                {l.stage === "Won" || l.stage === "Lost" ? <span className={`b ${l.stage === "Won" ? "b-ok" : "b-red"}`}>{l.stage}</span> : <span className={toneClass(l.chip.tone)}>{l.chip.text}</span>}
                {l.expected_value ? <small>BDT {lakhCr(l.expected_value)}</small> : null}
              </div>
              <div className="lr-act" onClick={(e) => e.stopPropagation()}>
                <select className="in" aria-label={`Stage of ${l.company}`} value={l.stage} onChange={(e) => { const st = e.target.value as Stage; if (st === "Lost") setLost(l); else void move(l, st); }}>{STAGES.map((x) => <option key={x}>{x}</option>)}</select>
                {telHref(l.phone) ? <a className="btn sm" href={telHref(l.phone)}>Call</a> : null}
                {waHref(l.phone) ? <a className="btn sm" href={waHref(l.phone)} target="_blank" rel="noreferrer">WhatsApp</a> : null}
              </div>
            </article>
          ))}
          {!shown.length && <div className="card" style={{ textAlign: "center", padding: 32 }}><p className="muted">{needle || stageF !== "open" ? "No lead matches." : "No leads yet."}</p><button className="btn pri" type="button" onClick={() => setAddOpen(true)}>+ Add your first lead</button></div>}
        </section>
      )}

      {addOpen && <Dialog open onOpenChange={(o) => !o && setAddOpen(false)}><DialogContent><DialogHeader><DialogTitle>New lead</DialogTitle><DialogDescription>Only company and phone are needed.</DialogDescription></DialogHeader><QuickAdd owners={data.filters.owners} execOnly={data.exec_only} onDone={async () => { setAddOpen(false); await refresh(); }} /></DialogContent></Dialog>}

      {lost && <LostDialog lead={lost} onClose={() => setLost(null)} onPick={(r) => { const l = lost; setLost(null); void move(l, "Lost", r); }} />}
      {won && (
        <Dialog open onOpenChange={(o) => !o && setWon(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>{won.company} is won</DialogTitle><DialogDescription>Link the next step so delivery can start.</DialogDescription></DialogHeader>
            <DialogFooter>
              <button className="btn" type="button" onClick={() => setWon(null)}>Later</button>
              <Link className="btn" to="/admin/crm/quotations" onClick={() => setWon(null)}>Create quotation</Link>
              <Link className="btn pri" to="/admin/crm/projects" onClick={() => setWon(null)}>Create project</Link>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {importOpen && <ImportDrawer onClose={() => setImportOpen(false)} onDone={refresh} />}
      {openId && <LeadDrawer id={openId} onClose={() => setOpen()} onChanged={refresh} />}
    </>
  );
}

function LostDialog({ lead, onClose, onPick }: { lead: LeadView; onClose: () => void; onPick: (r: string) => void }) {
  const [r, setR] = useState<string>("Price");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Why was {lead.company} lost?</DialogTitle><DialogDescription>Lost reasons show up in reports so the team can learn from them.</DialogDescription></DialogHeader>
        <div role="radiogroup" aria-label="Lost reason">{LOST_REASONS.map((x) => <label key={x} className="tg"><input type="radio" name="lost" checked={r === x} onChange={() => setR(x)} /> {x}</label>)}</div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" onClick={() => onPick(r)}>Mark as lost</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function QuickAdd({ owners, execOnly, onDone }: { owners: { id: string; name: string }[]; execOnly: boolean; onDone: () => Promise<unknown> }) {
  const empty = { company: "", contact_person: "", phone: "", source: "Website", product_interest: INTERESTS[0] as string, branch: "Dhaka", expected_capacity: "", assign_to: "auto" };
  const [v, setV] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  async function save() {
    if (!v.company.trim()) return void toast.error("Company is required.");
    if (v.phone.replace(/\D/g, "").length < 6) return void toast.error("Enter a phone or WhatsApp number.");
    setBusy(true);
    try { await api.leads.create(v); toast.success(`${v.company} added to New. A call task is set for the next 24 hours.`); setV(empty); await onDone(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <section>
      <div className={`frm ${more ? "show-adv" : "hide-adv"}`}>
        <div className="fld"><label htmlFor="q1">Company</label><input className="in" id="q1" value={v.company} onChange={set("company")} required /></div>
        <div className="fld"><label htmlFor="q2">Contact person</label><input className="in" id="q2" value={v.contact_person} onChange={set("contact_person")} /></div>
        <div className="fld"><label htmlFor="q3">Phone / WhatsApp</label><input className="in" id="q3" type="tel" placeholder="01XXX-XXXXXX" value={v.phone} onChange={set("phone")} required /></div>
        <div className="fld adv"><label htmlFor="q4">Source</label><select className="in" id="q4" value={v.source} onChange={set("source")}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="fld"><label htmlFor="q5">Product interest</label><select className="in" id="q5" value={v.product_interest} onChange={set("product_interest")}>{INTERESTS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="fld adv"><label htmlFor="q6">Branch</label><select className="in" id="q6" value={v.branch} onChange={set("branch")}><option>Dhaka</option><option>Chattogram</option></select></div>
        <div className="fld adv"><label htmlFor="q7">Expected capacity</label><input className="in" id="q7" placeholder="e.g. 20 m³/hr" value={v.expected_capacity} onChange={set("expected_capacity")} /></div>
        <div className="fld adv"><label htmlFor="q8">Assign to</label><select className="in" id="q8" value={v.assign_to} onChange={set("assign_to")} disabled={execOnly}>{execOnly ? <option value="auto">Me</option> : <><option value="auto">Auto (by branch and product)</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</>}</select></div>
      </div>
      <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}><button className="btn" type="button" onClick={() => setMore((m) => !m)} style={{ marginRight: "auto" }}>{more ? "Fewer details" : "More details (source, branch, capacity, owner)"}</button><button className="btn" type="button" onClick={() => setV(empty)}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Save lead</button></div>
    </section>
  );
}

const FIELDS: { k: keyof LeadInput; l: string; hints: RegExp }[] = [
  { k: "company", l: "Company", hints: /company|organi[sz]ation|business|name/i },
  { k: "contact_person", l: "Contact person", hints: /contact|person/i },
  { k: "phone", l: "Phone / WhatsApp", hints: /phone|mobile|whatsapp|cell/i },
  { k: "email", l: "Email", hints: /mail/i },
  { k: "source", l: "Source", hints: /source|channel/i },
  { k: "product_interest", l: "Product interest", hints: /product|interest/i },
  { k: "branch", l: "Branch", hints: /branch|city/i },
  { k: "expected_capacity", l: "Expected capacity", hints: /capacity/i },
  { k: "expected_value", l: "Expected value (BDT)", hints: /value|amount|budget/i },
];

function ImportDrawer({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const [head, setHead] = useState<string[]>([]);
  const [data, setData] = useState<unknown[][]>([]);
  const [map, setMap] = useState<Partial<Record<keyof LeadInput, number>>>({});
  const [result, setResult] = useState<{ created: number; errors: { row: number; message: string }[] } | null>(null);
  const [busy, setBusy] = useState(false);
  async function read(file?: File) {
    if (!file) return;
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer());
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, blankrows: false });
      const h = (rows[0] ?? []).map((x) => String(x ?? "").trim());
      setHead(h); setData(rows.slice(1)); setResult(null);
      const m: Partial<Record<keyof LeadInput, number>> = {};
      for (const f of FIELDS) { const i = h.findIndex((x, j) => f.hints.test(x) && !Object.values(m).includes(j)); if (i >= 0) m[f.k] = i; }
      setMap(m);
    } catch { toast.error("Could not read that file. Use .xlsx or .csv."); }
  }
  async function go() {
    setBusy(true);
    try {
      const rows = data.map((r) => { const o: Record<string, string | number> = {}; for (const f of FIELDS) { const i = map[f.k]; if (i !== undefined && r[i] !== undefined && r[i] !== null && r[i] !== "") o[f.k] = f.k === "expected_value" ? Number(String(r[i]).replace(/[^\d.]/g, "")) || 0 : String(r[i]).trim(); } return o as unknown as LeadInput; });
      const res = await api.leads.import({ rows });
      setResult(res); if (res.created) { toast.success(`${res.created} leads imported`); await onDone(); }
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  async function template() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([FIELDS.map((f) => f.l), ["Sample Mills Ltd.", "Mr. Alam", "01XXX-XXXXXX", "", "Exhibition", "Industrial RO plant", "Dhaka", "10 m³/hr", 1500000]]), "Leads");
    XLSX.writeFile(wb, "uh-leads-template.xlsx");
  }
  return (
    <SideDrawer open onOpenChange={(o) => !o && onClose()} title="Import leads from Excel" description="Upload .xlsx or .csv, match the columns, then import. Every lead starts in New with a call task."
      footer={<><button className="btn" type="button" onClick={template}>Download template</button><button className="btn pri" type="button" disabled={busy || !data.length || map.company === undefined || map.phone === undefined} onClick={go}>Import {data.length || ""} rows</button></>}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="fld"><label htmlFor="imp-f">File</label><input id="imp-f" className="in" type="file" accept=".xlsx,.xls,.csv" onChange={(e) => read(e.target.files?.[0])} /></div>
        {head.length > 0 && (
          <div className="card" style={{ padding: 16 }}>
            <div className="ch"><h3>Match columns</h3><span className="muted">{data.length} rows found</span></div>
            {FIELDS.map((f) => (
              <div className="row" key={f.k} style={{ marginBottom: 8 }}><span style={{ flex: "1 1 140px" }}>{f.l}{f.k === "company" || f.k === "phone" ? " *" : ""}</span>
                <select className="in" style={{ flex: "1 1 180px" }} aria-label={`Column for ${f.l}`} value={map[f.k] ?? ""} onChange={(e) => setMap({ ...map, [f.k]: e.target.value === "" ? undefined : Number(e.target.value) })}><option value="">Skip</option>{head.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</select></div>
            ))}
          </div>
        )}
        {result && (
          <div className="card" style={{ padding: 16 }}>
            <b>{result.created} imported{result.errors.length ? `, ${result.errors.length} skipped` : ""}</b>
            <ul className="rows" style={{ marginTop: 8 }}>{result.errors.slice(0, 20).map((e) => <li key={e.row}><span>Row {e.row}</span><span className="muted">{e.message}</span></li>)}</ul>
          </div>
        )}
      </div>
    </SideDrawer>
  );
}

function LeadDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => Promise<unknown> }) {
  const { data, error, refetch } = useQuery({ queryKey: ["crm", "lead", id], queryFn: () => api.leads.get({ id }), retry: false });
  const [log, setLog] = useState(false);
  const navigate = useNavigate();
  async function convert() {
    try { const r = await api.leads.convertToCustomer({ id }); toast.success(r.created ? "Customer created" : "Already a customer"); await onChanged(); navigate({ to: "/admin/crm/customers/$id", params: { id: r.customer_id } }); } catch (e) { err(e); }
  }
  async function done(task: string) { try { await api.tasks.update({ id: task, status: "Done" }); await refetch(); await onChanged(); } catch (e) { err(e); } }
  const l = data?.lead;
  return (
    <SideDrawer open onOpenChange={(o) => !o && onClose()} title={l?.company ?? "Lead"} {...(l ? { description: `${l.stage} · ${l.source ?? ""} · owner ${l.owner_name}` } : {})}
      footer={l ? <>
        {telHref(l.phone) ? <a className="btn" href={telHref(l.phone)}>Call</a> : <button className="btn" type="button" disabled>Call</button>}
        {waHref(l.phone) ? <a className="btn" href={waHref(l.phone)} target="_blank" rel="noreferrer">WhatsApp</a> : <button className="btn" type="button" disabled>WhatsApp</button>}
        <button className="btn pri" type="button" onClick={() => setLog(true)}>Log activity</button>
      </> : undefined}>
      {error ? <p className="muted">{error.message}</p> : !data || !l ? <p className="muted">Loading…</p> : (
        <div className="stack" style={{ gap: 18 }}>
          <div className="kv">
            <div><small>Expected value</small><b>{l.expected_value ? `BDT ${formatLakh(l.expected_value)}` : "Not set"}</b></div>
            <div><small>Next follow-up</small><b style={{ fontSize: 16 }}>{l.stage === "Won" || l.stage === "Lost" ? l.stage : l.chip.text}</b></div>
          </div>
          <ul className="rows">
            {([["Contact", l.contact_person], ["Phone", l.phone], ["Email", l.email], ["Interest", l.product_interest], ["Capacity", l.expected_capacity], ["Branch", l.branch_name], ["Lost reason", l.lost_reason]] as const).filter(([, v]) => v).map(([k, v]) => <li key={k}><span className="muted">{k}</span><b>{v}</b></li>)}
          </ul>
          {l.notes && <p className="muted" style={{ whiteSpace: "pre-line" }}>{l.notes}</p>}
          <div className="row">
            <Link className="btn sm" to="/admin/crm/surveys/new">Create survey</Link>
            <Link className="btn sm" to="/admin/crm/quotations">Create quotation</Link>
            <button className="btn sm" type="button" onClick={convert}>{l.customer_id ? "Open customer" : "Convert to customer"}</button>
            {l.inquiry_id && <Link className="btn sm" to="/admin/crm/leads/$id" params={{ id: l.id }}>Website inquiry</Link>}
          </div>
          <div><h3 style={{ marginBottom: 8 }}>Tasks</h3><ul className="rows">
            {data.tasks.map((t) => <li key={t.id}><div className="g"><b style={{ textDecoration: t.status === "Done" ? "line-through" : undefined }}>{t.title}</b><small>{when(t.due_at)}</small></div>{t.status === "Done" ? <span className="b b-ok">Done</span> : <button className="lnk" type="button" onClick={() => done(t.id)}>Mark done</button>}</li>)}
            {!data.tasks.length && <li className="muted">No tasks.</li>}
          </ul></div>
          {(data.quotes.length > 0 || data.surveys.length > 0) && <div><h3 style={{ marginBottom: 8 }}>Survey and quotations</h3><ul className="rows">
            {data.surveys.map((s) => <li key={s.id}><div className="g"><b>{s.title}</b><small>{when(s.at)}</small></div><span className="b b-teal">Survey</span></li>)}
            {data.quotes.map((q) => <li key={q.id}><div className="g"><b>{q.number} · v{q.version}</b><small>BDT {lakhCr(q.total)}</small></div><span className="b b-warn">{q.status}</span></li>)}
          </ul></div>}
          <div><h3 style={{ marginBottom: 8 }}>Timeline</h3><ul className="tl">
            {data.activities.map((a) => <li key={a.id}><div className={`pt ${a.type === "call" ? "t-teal" : a.type === "visit" ? "t-ok" : a.type === "whatsapp" ? "t-warn" : "t-navy"}`}>{(a.type ?? "n")[0]!.toUpperCase()}</div><div><b>{a.title}</b><small>{when(a.occurred_at)} · {a.by}{a.outcome ? ` · ${a.outcome}` : ""}</small>{a.body && <p className="muted" style={{ marginTop: 4 }}>{a.body}</p>}</div></li>)}
            {!data.activities.length && <li className="muted">No activity yet.</li>}
          </ul></div>
        </div>
      )}
      {log && <LogActivityDialog entity="lead" id={id} onClose={() => setLog(false)} onDone={async () => { await refetch(); await onChanged(); }} />}
    </SideDrawer>
  );
}
