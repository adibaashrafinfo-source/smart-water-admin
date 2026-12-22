import { useRef, useState } from "react";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { api } from "@/api";
import { formatLakh } from "@/lib/rules/money";
import { lakhCr } from "@/lib/rules/crm";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err, dayMon } from "@/components/inventory/shared";
import { Benefit } from "@/components/inventory/ProductsPage";
import { PickDialog } from "./QuotationBuilder";
import { Steps } from "@/components/common/Easy";
import { CommissionRows, EditCommissionDialog, toPayload, type CommRow } from "./CommissionEditor";

const tone = (s: string) => (s === "Delayed" ? "b-red" : s === "Completed" ? "b-gray" : "b-ok");

export function ProjectsPage({ selected }: { selected?: string | undefined }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useSuspenseQuery({ queryKey: ["crm", "projects"], queryFn: () => api.projects.list() });
  const [tab, setTab] = useState<"All" | "Delayed" | "Completed">("All");
  const [conv, setConv] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [issue, setIssue] = useState(false);
  const [editComm, setEditComm] = useState(false);
  const [recv, setRecv] = useState(false);
  const [costOpen, setCostOpen] = useState(false);
  const fid = selected && data.rows.some((r) => r.id === selected) ? selected : data.featured;
  const { data: p } = useQuery({ queryKey: ["crm", "project", fid], queryFn: () => api.projects.get({ id: fid! }), enabled: !!fid });
  const file = useRef<HTMLInputElement>(null);
  const rows = data.rows.filter((r) => tab === "All" || r.status === tab);
  const refresh = () => qc.invalidateQueries({ queryKey: ["crm"] });
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); await refresh(); } catch (e) { err(e); } };
  function exportCsv() {
    const csv = [["Project", "Customer", "Engineer", "Stage", "Delivery", "Payment", "Status"], ...data.rows.map((r) => [`${r.number} ${r.name}`, r.customer, r.engineer, r.stage, r.delivery_on?.slice(0, 10) ?? "", r.payment, r.status])].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "uh-projects.csv"; a.click();
  }
  async function upload(f?: File) {
    if (!f || !p) return;
    try { const m = await api.media.upload(f, { bucket: "documents" }); await api.projects.addDocument({ id: p.id, name: f.name, url: m.url ?? "" }); toast.success("Document added"); await refresh(); } catch (e) { err(e); }
  }
  async function openDoc(url?: string) { if (!url) { toast.info("Demo document — no file stored."); return; } const u = await api.media.resolve({ url }); if (u) window.open(u, "_blank"); }

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">07 · Projects &amp; Orders</div><h1>Project tracker</h1><p>Every plant from order to handover, with stages, payments and materials in one place.</p></div>
        <div className="acts"><button className="btn" type="button" onClick={exportCsv}>Export list</button>{data.can.edit && <button className="btn" type="button" disabled={!data.approved.length} title={data.approved.length ? undefined : "No approved quotations waiting"} onClick={() => setConv(true)}>From an approved quotation</button>}{data.can.edit && <button className="btn pri" type="button" onClick={() => setNewProject(true)}>+ New project</button>}</div>
      </div>
      <Steps items={["Create the project (customer, name, value)", "Move it stage by stage", "Issue materials from stock", "Mark each payment received"]} />
      <section className="g4">
        <div className="card kpi"><div className="l">Active projects</div><div className="v">{data.kpi.active}</div></div>
        <div className="card kpi"><div className="l">Delayed</div><div className="v" style={{ color: data.kpi.delayed ? "var(--red-d)" : undefined }}>{data.kpi.delayed}</div><div className="d">{data.kpi.delay_note ?? "None"}</div></div>
        <div className="card kpi"><div className="l">Handover this month</div><div className="v">{data.kpi.handover}</div></div>
        <div className="card kpi"><div className="l">Payments pending</div><div className="v">{lakhCr(data.kpi.pending)}</div><div className="d">BDT</div></div>
      </section>
      {p && (
        <section className="card">
          <div className="ch"><h3>{p.number} · {p.customer} · {p.title}</h3><div className="row"><span className={`b ${p.status === "Delayed" ? "b-red" : "b-warn"}`}>{p.status === "Completed" ? "Completed" : p.stage}</span>{data.can.edit && p.status !== "Completed" && <button className="btn" type="button" onClick={() => run(() => api.projects.advance({ id: p.id }), "Stage updated")}>{p.stage === "Handover" ? "Complete handover" : "Next stage"}</button>}</div></div>
          <div className="steps">{p.steps.map((s) => <div key={s.name} className={`st ${s.state === "done" ? "done" : s.state === "current" ? "now" : ""}`}>{s.name}<small>{s.state === "done" ? `Done${s.at ? ` · ${dayMon(s.at)}` : ""}` : s.state === "current" ? "In progress" : "Pending"}</small></div>)}</div>
          <div className="row" style={{ marginTop: 16, gap: 14, flexWrap: "nowrap" }}><div className="bar" style={{ flex: 1 }}><i style={{ width: `${p.progress}%` }} /></div><b>{p.progress}% complete</b></div>
        </section>
      )}
      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>All projects</h3><div className="tabs">{(["All", "Delayed", "Completed"] as const).map((t) => <button key={t} type="button" className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div></div>
          <div className="scroll">
            <table className="tbl" style={{ minWidth: 640 }}>
              <thead><tr><th>Project</th><th>Engineer</th><th>Stage</th><th>Delivery</th><th>Payment</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((r) => <tr key={r.id} style={{ cursor: "pointer", background: r.id === fid ? "var(--bg)" : undefined }} onClick={() => navigate({ to: "/admin/crm/projects", search: { id: r.id } })}><td><b>{r.name}</b><br /><small className="muted">{r.number} · {r.customer}</small></td><td>{r.engineer}</td><td>{r.stage}</td><td>{r.status === "Completed" ? "Done" : dayMon(r.delivery_on)}</td><td>{r.payment}</td><td><span className={`b ${tone(r.status)}`}>{r.status}</span></td></tr>)}
                {!rows.length && <tr><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 20 }}>No projects here.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack narrow">
          {p && <div className="card">
            <div className="ch"><h3>Payments from customer</h3>{data.can.money && p.milestones.some((m) => m.status !== "Received") && <button className="btn pri sm" type="button" onClick={() => setRecv(true)}>+ Receive payment</button>}</div>
            <ul className="rows">{p.milestones.map((m) => <li key={m.id}><div className="g"><b>{m.label}</b><small>BDT {formatLakh(m.amount)}{m.paid && m.status !== "Received" ? ` · received ${formatLakh(m.paid)}, left ${formatLakh(m.amount - m.paid)}` : ""}</small></div><span className={`b ${m.status === "Received" ? "b-ok" : m.paid ? "b-warn" : m.status === "Pending" ? "b-warn" : "b-gray"}`}>{m.status === "Received" ? "Received" : m.paid ? "Part paid" : m.status}</span></li>)}
              {!p.milestones.length && <li className="muted">No milestones.</li>}</ul>
            {p.payments.length > 0 && <><div className="ch" style={{ marginTop: 12 }}><h3 style={{ fontSize: 14 }}>Payment history</h3><small className="muted">Total BDT {formatLakh(p.received_total)}</small></div>
              <ul className="rows">{p.payments.map((x) => <li key={x.id}><div className="g"><b>BDT {formatLakh(x.amount)} · {x.method}</b><small>{dayMon(x.at)} · {x.by_name}{x.reference ? ` · ${x.reference}` : ""}</small></div></li>)}</ul></>}
          </div>}
          {p && "costing" in p && p.costing && <div className="card">
            <div className="ch"><h3>Project costing</h3><button className="lnk" type="button" onClick={() => setCostOpen(true)}>+ Add cost</button></div>
            <ul className="rows">
              <li><span>Project value</span><b>BDT {formatLakh(p.costing.value)}</b></li>
              <li><span>Materials from stock</span><b>– {formatLakh(p.costing.materials)}</b></li>
              {p.costing.costs.map((c) => <li key={c.id}><span>{c.label}<small className="muted" style={{ display: "block" }}>{c.date}</small></span><span><b>– {formatLakh(c.amount)}</b> <button className="lnk" type="button" aria-label={`Remove ${c.label}`} onClick={() => run(() => api.projects.removeCost({ id: p.id, cost_id: c.id }), "Cost removed")}>×</button></span></li>)}
              <li><b>Profit</b><b style={{ color: p.costing.profit > 0 ? "var(--ok)" : "var(--red-d)" }}>BDT {formatLakh(p.costing.profit)} · {p.costing.margin_pct}%</b></li>
            </ul>
            <small className="muted">Commission is paid on this profit, after the project is completed.</small>
          </div>}
          {p && "commissions" in p && p.commissions && <div className="card">
            <div className="ch"><h3>Commission</h3>{data.can.commission && <button className="lnk" type="button" onClick={() => setEditComm(true)}>{p.commissions.length ? "Edit" : "+ Add"}</button>}</div>
            <ul className="rows">{p.commissions.map((c) => <li key={c.id}><div className="g"><b>{c.name} · {c.percent}%</b><small>{c.state}</small></div><b>BDT {formatLakh(c.amount)}</b></li>)}{!p.commissions.length && <li className="muted">No commission on this project.</li>}</ul>
            <small className="muted">Percent of the profit. Added to the salary sheet after the project is completed.</small>
          </div>}
          {p && <div className="card">
            <div className="ch"><h3>Documents</h3>{data.can.edit && <button className="lnk" type="button" onClick={() => file.current?.click()}>+ Upload</button>}</div>
            <input ref={file} type="file" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            <ul className="rows">{p.docs.map((d) => <li key={d.id}><button type="button" className="lnk" onClick={() => openDoc(d.url)}>{d.name}</button><small className="muted">{dayMon(d.at)}</small></li>)}{!p.docs.length && <li className="muted">No documents yet.</li>}</ul>
          </div>}
          {p && <div className="card">
            <div className="ch"><h3>Materials</h3>{data.can.issue && p.materials.length > 0 && <button className="btn" type="button" onClick={() => setIssue(true)}>Issue material</button>}</div>
            <ul className="rows">{p.materials.map((m) => <li key={m.product_id}><div className="g"><b>{m.name}</b><small>{m.sku}</small></div><span className={`b ${m.issued >= m.planned ? "b-ok" : "b-gray"}`}>{m.issued} / {m.planned}</span></li>)}{!p.materials.length && <li className="muted">No catalog items on this project.</li>}</ul>
          </div>}
        </div>
      </section>
      <Benefit title="Every project on time, every payment collected" items={[["One timeline", "Everyone sees the current stage."], ["Delay warnings", "Late deliveries show in red."], ["Milestone billing", "Accounts marks each payment received."], ["Stock linked", "Issued materials leave inventory automatically."]]} />
      {conv && <PickDialog title="Convert quotation to project" desc="Approved quotations without a project." label="Quotation" options={data.approved.map((q) => ({ v: q.id, l: q.label }))} cta="Create project" onClose={() => setConv(false)} onSave={async (id) => { try { const r = await api.quotations.toProject({ id }); toast.success(`${r.number} created`); setConv(false); await refresh(); await navigate({ to: "/admin/crm/projects", search: { id: r.id } }); } catch (e) { err(e); } }} />}
      {newProject && <NewProjectDialog data={data} onClose={() => setNewProject(false)} onDone={async (id) => { await refresh(); navigate({ to: "/admin/crm/projects", search: { id } as never }); }} />}
      {recv && p && <ReceiveDialog project={p} onClose={() => setRecv(false)} onDone={refresh} />}
      {costOpen && p && <CostDialog id={p.id} onClose={() => setCostOpen(false)} onDone={refresh} />}
      {editComm && p && "commissions" in p && p.commissions && data.employees && <EditCommissionDialog project={{ id: p.id, number: p.number, commission_base: p.commission_base ?? 0, commissions: p.commissions }} employees={data.employees} onClose={() => setEditComm(false)} onDone={refresh} />}
      {issue && p && <IssueDialog project={p} warehouses={data.warehouses} onClose={() => setIssue(false)} onDone={refresh} />}
    </>
  );
}

function IssueDialog({ project, warehouses, onClose, onDone }: { project: { id: string; number: string; materials: { product_id: string; name: string; planned: number; issued: number }[] }; warehouses: { id: string; name: string }[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [wh, setWh] = useState(warehouses[0]?.id ?? "");
  const [q, setQ] = useState<Record<string, number>>({});
  async function save() {
    try { const r = await api.projects.issueMaterials({ project_id: project.id, warehouse_id: wh, lines: Object.entries(q).map(([product_id, qty]) => ({ product_id, qty })) }); toast.success(`${r.items} items issued`); await onDone(); onClose(); } catch (e) { err(e); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Issue material · {project.number}</DialogTitle><DialogDescription>Stock leaves the warehouse and is linked to this project.</DialogDescription></DialogHeader>
        <div className="fld"><label htmlFor="iw">Warehouse</label><select id="iw" className="in" value={wh} onChange={(e) => setWh(e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
        <ul className="rows">{project.materials.map((m) => <li key={m.product_id}><div className="g"><b>{m.name}</b><small>{m.planned - m.issued} left</small></div><input className="in num" type="number" min={0} max={m.planned - m.issued} aria-label={`Quantity ${m.name}`} style={{ width: 80 }} value={q[m.product_id] ?? 0} onChange={(e) => setQ({ ...q, [m.product_id]: Number(e.target.value) })} /></li>)}</ul>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" onClick={save}>Issue</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewProjectDialog({ data, onClose, onDone }: { data: { customers: { id: string; name: string }[]; engineers: { id: string; name: string }[]; default_terms: string; employees?: { id: string; name: string; designation: string }[] | undefined }; onClose: () => void; onDone: (id: string) => Promise<unknown> }) {
  const [f, setF] = useState({ customer_id: "", title: "", value: "", delivery_on: "", engineer_id: "", payment_terms: data.default_terms });
  const [comm, setComm] = useState<CommRow[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  async function save() {
    setBusy(true);
    try {
      const r = await api.projects.create({ customer_id: f.customer_id, title: f.title, value: Number(f.value) || 0, ...(f.delivery_on ? { delivery_on: f.delivery_on } : {}), ...(f.engineer_id ? { engineer_id: f.engineer_id } : {}), payment_terms: f.payment_terms, ...(data.employees && toPayload(comm).length ? { commissions: toPayload(comm) } : {}) });
      toast.success(`${r.number} created with ${r.stages} stages${r.milestones ? ` and ${r.milestones} payment steps` : ""}`);
      await onDone(r.id); onClose();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New project</DialogTitle><DialogDescription>Start a project without a quotation. You can add materials and payments after.</DialogDescription></DialogHeader>
        <div style={{ display: "grid", gap: 10 }}>
          <label className="fld"><span>Customer *</span><select className="in" value={f.customer_id} onChange={(e) => set("customer_id", e.target.value)}><option value="">Choose…</option>{data.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>{!data.customers.length && <small className="muted">No customers yet. Add one in Customers first.</small>}</label>
          <label className="fld"><span>Project name *</span><input className="in" value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. 10 m³/hr RO plant" /></label>
          <label className="fld"><span>Project value (BDT)</span><input className="in" inputMode="decimal" value={f.value} onChange={(e) => set("value", e.target.value.replace(/[^\d.]/g, ""))} /></label>
          <label className="fld"><span>Project manager / engineer in charge</span><select className="in" value={f.engineer_id} onChange={(e) => set("engineer_id", e.target.value)}><option value="">Me (the person creating it)</option>{data.engineers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          {data.employees && <div className="fld"><span>Commission (admin only)</span><CommissionRows employees={data.employees} rows={comm} onChange={setComm} value={0} /><small className="muted">Choose the employees who earn commission and the % of the project profit (value minus costs). It is added to their salary sheet after the project is completed.</small></div>}
          <label className="fld"><span>Delivery date</span><input className="in" type="date" value={f.delivery_on} onChange={(e) => set("delivery_on", e.target.value)} /></label>
          <label className="fld"><span>Payment plan</span><input className="in" value={f.payment_terms} onChange={(e) => set("payment_terms", e.target.value)} /><small className="muted">Example: 50% advance, 40% on delivery, 10% after commissioning</small></label>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy || !f.customer_id || !f.title.trim()} onClick={save}>{busy ? "Creating…" : "Create project"}</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const PAY_HOW = ["Cash", "Bank transfer", "bKash", "Nagad", "Rocket"] as const;
function ReceiveDialog({ project, onClose, onDone }: { project: { id: string; number: string; milestones: { id: string; label: string; amount: number; status: string; paid?: number | undefined }[] }; onClose: () => void; onDone: () => Promise<unknown> }) {
  const open = project.milestones.filter((m) => m.status !== "Received");
  const [step, setStep] = useState("");
  const due = (step ? open.filter((m) => m.id === step) : open).reduce((a, m) => a + m.amount - (m.paid ?? 0), 0);
  const [amount, setAmount] = useState("");
  const [how, setHow] = useState<string>("Cash");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const r = await api.projects.receivePayment({ id: project.id, amount: Number(amount), method: how, ...(ref.trim() ? { reference: ref.trim() } : {}), ...(step ? { milestone_id: step } : {}) });
      toast.success(`BDT ${formatLakh(r.received)} received${r.still_to_receive > 0 ? `. BDT ${formatLakh(r.still_to_receive)} still to come.` : ". All paid."}`);
      await onDone(); onClose();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="uh-dlg sm:max-w-[520px]">
        <DialogHeader><DialogTitle>Receive payment · {project.number}</DialogTitle><DialogDescription>Full or part payment. Still to receive: BDT {formatLakh(due)}.</DialogDescription></DialogHeader>
        <div style={{ display: "grid", gap: 12 }}>
          <label className="fld"><span>For which payment step?</span><select className="in" value={step} onChange={(e) => setStep(e.target.value)}><option value="">Next steps in order (automatic)</option>{open.map((m) => <option key={m.id} value={m.id}>{m.label} · left {formatLakh(m.amount - (m.paid ?? 0))}</option>)}</select></label>
          <label className="fld"><span>Amount received (BDT)</span><input className="in" inputMode="decimal" value={amount} placeholder={String(due)} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></label>
          <div className="fld"><span>Paid by</span><div className="pm-row">{PAY_HOW.map((m) => <button key={m} type="button" className={`pm${how === m ? " on" : ""}`} onClick={() => setHow(m)}>{m}</button>)}</div></div>
          {how !== "Cash" && <label className="fld"><span>{how === "Bank transfer" ? "Bank / cheque / transfer reference" : "Transaction ID"}</span><input className="in" value={ref} onChange={(e) => setRef(e.target.value)} /></label>}
        </div>
        <DialogFooter className="uh-dlg-foot"><button className="btn" type="button" onClick={() => setAmount(String(due))}>Full amount</button><span style={{ marginRight: "auto" }} /><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy || !(Number(amount) > 0)} onClick={save}>{busy ? "Saving…" : "Save payment"}</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CostDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api.projects.addCost({ id, label, amount: Number(amount) }); toast.success("Cost added"); await onDone(); onClose(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="uh-dlg sm:max-w-[460px]">
        <DialogHeader><DialogTitle>Add project cost</DialogTitle><DialogDescription>Transport, labour, site or other expense. Materials issued from stock are counted automatically.</DialogDescription></DialogHeader>
        <div style={{ display: "grid", gap: 12 }}>
          <label className="fld"><span>What was it for?</span><input className="in" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Transport to site" /></label>
          <label className="fld"><span>Amount (BDT)</span><input className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></label>
        </div>
        <DialogFooter className="uh-dlg-foot"><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy || !label.trim() || !(Number(amount) > 0)} onClick={save}>Add cost</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
