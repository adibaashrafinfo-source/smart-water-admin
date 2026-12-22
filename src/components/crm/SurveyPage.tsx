import { useEffect, useMemo, useRef, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Steps, MoreToggle } from "@/components/common/Easy";
import { toast } from "sonner";
import { api } from "@/api";
import type { SurveyInput, SurveyPhoto } from "@/api/mock/crm-ops";
import { recommendSystems, surveyProgress } from "@/lib/rules/quotes";
import { Benefit } from "@/components/inventory/ProductsPage";
import { err, initials } from "@/components/inventory/shared";

const SOURCES = ["Deep tube-well", "Surface water", "Seawater", "Municipal supply"];
const APPS = ["Pharmaceutical process water", "Drinking water", "Boiler feed", "Swimming pool", "Effluent / sewage"];
const SLOTS = ["Pump room", "Water tank", "Installation space"];
const EMPTY: SurveyInput = { photos: [], recommended: [] };

function Photo({ p, onRemove, disabled }: { p: SurveyPhoto; onRemove: () => void; disabled: boolean }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => { let on = true; void api.media.resolve({ url: p.url }).then((u) => on && setSrc(u ?? undefined)); return () => { on = false; }; }, [p.url]);
  return (
    <div className="card" style={{ boxShadow: "none", padding: 8, textAlign: "center" }}>
      {src ? <img src={src} alt={p.slot} style={{ width: "100%", height: 110, objectFit: "cover", borderRadius: 10 }} /> : <div style={{ height: 110 }} />}
      <div className="row" style={{ justifyContent: "space-between", marginTop: 6 }}><small className="muted">{p.slot}</small>{!disabled && <button type="button" className="lnk" onClick={onRemove}>Remove</button>}</div>
    </div>
  );
}

export function SurveyPage({ id }: { id?: string | undefined }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: opts } = useSuspenseQuery({ queryKey: ["crm", "survey-options"], queryFn: () => api.surveys.options() });
  const { data: existing } = useSuspenseQuery({ queryKey: ["crm", "survey", id ?? "new"], queryFn: () => (id ? api.surveys.get({ id }) : Promise.resolve(null)) });
  const [f, setF] = useState<SurveyInput>(() => (existing ? { ...EMPTY, ...existing } : { ...EMPTY, visit_on: new Date().toISOString().slice(0, 10), engineer_id: opts.engineers[0]?.id }));
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState("");
  const locked = existing ? !existing.can_edit : false;
  const set = <K extends keyof SurveyInput>(k: K, v: SurveyInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === "" ? undefined : Number(v));
  const auto = useMemo(() => recommendSystems({ source: f.water_source, tds: f.tds, iron: f.iron, application: f.application, capacity: f.capacity }), [f.water_source, f.tds, f.iron, f.application, f.capacity]);
  const rec = f.recommended.length ? f.recommended : auto;
  const prog = surveyProgress(f);
  const eng = opts.engineers.find((e) => e.id === f.engineer_id);

  async function save(submit: boolean) {
    setBusy(true);
    try {
      const r = await api.surveys.save({ id, data: { ...f, recommended: rec }, submit });
      toast.success(submit ? `${r.number} submitted` : `${r.number} saved as draft`);
      await qc.invalidateQueries({ queryKey: ["crm"] });
      if (!id) await navigate({ to: "/admin/crm/surveys/$id", params: { id: r.id } });
      return r.id;
    } catch (e) { err(e); return undefined; } finally { setBusy(false); }
  }
  async function toQuote() {
    const sid = id && locked ? id : await save(false);
    if (!sid) return;
    try { const r = await api.surveys.createQuotation({ id: sid }); toast.success("Draft quotation created"); await navigate({ to: "/admin/crm/quotations/$id", params: { id: r.id } }); } catch (e) { err(e); }
  }
  async function upload(fl: File | undefined) {
    if (!fl) return;
    try { const m = await api.media.upload(fl, { bucket: "documents" }); set("photos", [...f.photos, { id: m.id, slot: slot || `Photo ${f.photos.length + 1}`, url: m.url ?? "", name: fl.name }]); } catch (e) { err(e); }
  }
  const pick = (s: string) => { setSlot(s); file.current?.click(); };
  const chips = (k: "water_source" | "application", list: string[]) => (
    <div className="tabs" role="radiogroup" aria-label={k === "water_source" ? "Water source" : "Application"} style={{ flexWrap: "wrap" }}>
      {list.map((o) => <button key={o} type="button" role="radio" aria-checked={f[k] === o} disabled={locked} className={`tab${f[k] === o ? " on" : ""}`} onClick={() => set(k, o)}>{o}</button>)}
    </div>
  );
  const inp = (k: keyof SurveyInput, label: string, type: "text" | "number" | "date" = "text", adv = false) => (
    <div className={adv ? "fld adv" : "fld"}><label htmlFor={`sv-${k}`}>{label}</label><input id={`sv-${k}`} className="in" type={type} step="any" disabled={locked} value={(f[k] as string | number | undefined) ?? ""} onChange={(e) => set(k, (type === "number" ? num(e.target.value) : e.target.value) as never)} /></div>
  );

  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">05 · Site Survey &amp; Requirement</div><h1>{existing ? `Site survey ${existing.number}` : "Site survey form"}</h1><p>Fill this on site: who the customer is, how the water tests, and what they need. The system suggests a plant and makes the quotation for you.</p></div>
        {!locked && <div className="acts"><button className="btn" type="button" disabled={busy} onClick={() => save(false)}>Save draft</button><button className="btn pri" type="button" disabled={busy} onClick={() => save(true)}>Submit survey</button></div>}
      </div>
      <Steps items={["Choose the customer and site", "Test the water (TDS, iron, pH)", "Write what the customer needs", "Take photos", "Create the quotation"]} />
      <MoreToggle more={more} onToggle={() => setMore((m) => !m)} simple="Simple form: customer, address, water test, what they need, photos. Hardness, hours, space, power and dates are under more options." />
      <section className={`split ${more ? "show-adv" : "hide-adv"}`}>
        <div className="stack wide">
          <div className="card">
            <h3 className="sec">1 · Site information</h3>
            <div className="frm">
              <div className="fld"><label htmlFor="sv-c">Customer</label><select id="sv-c" className="in" disabled={locked} value={f.customer_id ?? ""} onChange={(e) => { const c = opts.customers.find((x) => x.id === e.target.value); setF((x) => ({ ...x, customer_id: e.target.value || undefined, address: x.address || c?.address })); }}><option value="">Choose customer</option>{opts.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              {inp("address", "Site address")}
              {inp("visit_on", "Visit date", "date")}
              <div className="fld adv"><label htmlFor="sv-e">Engineer</label><select id="sv-e" className="in" disabled={locked} value={f.engineer_id ?? ""} onChange={(e) => set("engineer_id", e.target.value)}>{opts.engineers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            </div>
          </div>
          <div className="card">
            <h3 className="sec">2 · Water source and quality</h3>
            <div className="fld" style={{ marginBottom: 14 }}><label>Water source</label>{chips("water_source", SOURCES)}</div>
            <div className="frm">{inp("tds", "TDS (ppm)", "number")}{inp("iron", "Iron (ppm)", "number")}{inp("ph", "pH", "number")}{inp("hardness", "Hardness (ppm)", "number", true)}{inp("turbidity", "Turbidity", "text", true)}</div>
          </div>
          <div className="card">
            <h3 className="sec">3 · Customer requirement</h3>
            <div className="fld" style={{ marginBottom: 14 }}><label>Application</label>{chips("application", APPS)}</div>
            <div className="frm">{inp("capacity", "Required capacity")}{inp("hours", "Operating hours per day", "text", true)}{inp("space", "Space available", "text", true)}{inp("power", "Power supply", "text", true)}{inp("target_on", "Target date", "date", true)}</div>
            <div className="fld" style={{ marginTop: 16 }}><label htmlFor="sv-n">Engineer notes</label><textarea id="sv-n" className="in" disabled={locked} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></div>
          </div>
          <div className="card">
            <h3 className="sec">4 · Site photos</h3>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            <div className="g4">
              {SLOTS.map((s) => { const p = f.photos.find((x) => x.slot === s); return p ? <Photo key={s} p={p} disabled={locked} onRemove={() => set("photos", f.photos.filter((x) => x.id !== p.id))} /> : <button key={s} type="button" disabled={locked} className="card" style={{ boxShadow: "none", borderStyle: "dashed", textAlign: "center", padding: "30px 10px" }} onClick={() => pick(s)}><div className="muted">{s}</div><div className="b b-gray" style={{ marginTop: 8 }}>Upload</div></button>; })}
              {f.photos.filter((p) => !SLOTS.includes(p.slot)).map((p) => <Photo key={p.id} p={p} disabled={locked} onRemove={() => set("photos", f.photos.filter((x) => x.id !== p.id))} />)}
              {!locked && <button type="button" className="card" style={{ boxShadow: "none", borderStyle: "dashed", textAlign: "center", padding: "30px 10px" }} onClick={() => pick("")}><div className="muted">+ Add photo</div></button>}
            </div>
          </div>
        </div>
        <div className="stack narrow">
          <div className="card">
            <div className="ch"><h3>Survey progress</h3><span className={`b ${existing?.status === "Submitted" ? "b-ok" : "b-warn"}`}>{existing?.status === "Submitted" ? "Submitted" : "In progress"}</span></div>
            <div className="bar"><i style={{ width: `${(prog.done / 4) * 100}%` }} /></div>
            <p className="muted" style={{ marginTop: 8 }}>{prog.done} of 4 sections complete</p>
            <ul className="rows" style={{ marginTop: 12 }}>{prog.items.map((i) => <li key={i.label}><div className="g"><b>{i.label}</b></div><span className={`b ${i.done ? "b-ok" : "b-warn"}`}>{i.done ? "Done" : i.note ?? "To do"}</span></li>)}</ul>
          </div>
          <div className="card">
            <div className="ch"><h3>Recommended system</h3></div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {rec.map((r) => <span key={r} className="b b-navy">{r}{!locked && <button type="button" aria-label={`Remove ${r}`} style={{ marginLeft: 6 }} onClick={() => set("recommended", rec.filter((x) => x !== r))}>×</button>}</span>)}
              {!rec.length && <span className="muted">Enter water quality to see a recommendation.</span>}
            </div>
            {!locked && <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("add")?.toString().trim(); if (v) { set("recommended", [...rec, v]); e.currentTarget.reset(); } }}><input name="add" className="in" aria-label="Add system" placeholder="Add system" style={{ flex: 1 }} /><button className="btn" type="submit">Add</button></form>}
            <p className="muted" style={{ marginTop: 12 }}>Based on iron {f.iron ?? "—"} ppm and TDS {f.tds?.toLocaleString("en-IN") ?? "—"} ppm. Engineer can edit before creating the quotation.</p>
            {(existing?.can_quote ?? true) && <button className="btn pri" type="button" disabled={busy || !f.customer_id} style={{ marginTop: 14, width: "100%" }} onClick={toQuote}>{existing?.quotation_id ? "Open quotation" : "Create quotation from survey"}</button>}
          </div>
          <div className="card">
            <div className="ch"><h3>Assigned engineer</h3></div>
            {eng ? <div className="who"><div className="av t">{initials(eng.name)}</div><div><b>{eng.name}</b><small>{eng.role} · {eng.branch}</small></div></div> : <p className="muted">Not assigned</p>}
          </div>
        </div>
      </section>
      <Benefit title="Survey once, quote correctly" items={[["Right system first time", "Water test values decide the recommendation."], ["Photos on file", "Everyone sees the site before the visit."], ["No re-typing", "The survey becomes a draft quotation."], ["Engineer accountability", "Each survey has an owner and a date."]]} />
    </>
  );
}
