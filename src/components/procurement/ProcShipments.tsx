import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { Failed, Header, Loading, bdt } from "@/components/accounts/common";
import { MoreToggle, Steps } from "@/components/common/Easy";
import { flagPill } from "./ProcOverview";

type Ship = NonNullable<Awaited<ReturnType<typeof api.procurement.shipments>>>["rows"][number];
interface Form {
  id?: string; po_id: string; lc_number: string; lc_bank: string; lc_amount: string; lc_open_date: string; lc_expiry: string; invoice_no: string; bl_no: string; vessel: string; port_from: string; port_to: string; etd: string; eta: string; notes: string;
  freight: string; duty: string; vat_ait: string; cnf: string; transport: string; other: string; docs: Ship["docs"];
}
const blank = (): Form => ({ po_id: "", lc_number: "", lc_bank: "", lc_amount: "", lc_open_date: "", lc_expiry: "", invoice_no: "", bl_no: "", vessel: "", port_from: "", port_to: "Chattogram", etd: "", eta: "", notes: "", freight: "", duty: "", vat_ait: "", cnf: "", transport: "", other: "", docs: [] });
const fromShip = (s: Ship): Form => ({
  id: s.id, po_id: s.po_id, lc_number: s.lc_number ?? "", lc_bank: s.lc_bank ?? "", lc_amount: s.lc_amount ? String(s.lc_amount) : "", lc_open_date: s.lc_open_date ?? "", lc_expiry: s.lc_expiry ?? "", invoice_no: s.invoice_no ?? "", bl_no: s.bl_no ?? "", vessel: s.vessel ?? "",
  port_from: s.port_from ?? "", port_to: s.port_to ?? "", etd: s.etd ?? "", eta: s.eta ?? "", notes: s.notes ?? "",
  freight: String(s.charges.freight || ""), duty: String(s.charges.duty || ""), vat_ait: String(s.charges.vat_ait || ""), cnf: String(s.charges.cnf || ""), transport: String(s.charges.transport || ""), other: String(s.charges.other || ""), docs: s.docs,
});
const n = (s: string) => Number(s) || 0;

export function ProcShipments() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["procurement", "shipments"], queryFn: () => api.procurement.shipments() });
  const [f, setF] = useState<Form | null>(null);
  const [more, setMore] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const d = q.data;
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["procurement"] }); await qc.invalidateQueries({ queryKey: ["inventory"] }); };
  const save = useMutation({
    mutationFn: (x: Form) => api.procurement.shipmentSave({
      ...(x.id ? { id: x.id } : { po_id: x.po_id }), lc_number: x.lc_number, lc_bank: x.lc_bank, ...(x.lc_amount ? { lc_amount: n(x.lc_amount) } : {}), lc_open_date: x.lc_open_date, lc_expiry: x.lc_expiry, invoice_no: x.invoice_no, bl_no: x.bl_no, vessel: x.vessel,
      port_from: x.port_from, port_to: x.port_to, etd: x.etd, eta: x.eta, notes: x.notes, docs: x.docs, charges: { freight: n(x.freight), duty: n(x.duty), vat_ait: n(x.vat_ait), cnf: n(x.cnf), transport: n(x.transport), other: n(x.other) },
    }),
    onSuccess: async () => { toast.success("Shipment saved"); setF(null); await refresh(); },
    onError: err,
  });
  const advance = async (s: Ship, stage?: string) => { try { await api.procurement.shipmentStage({ id: s.id, ...(stage ? { stage: stage as never } : {}) }); toast.success(`${s.number} → ${stage ?? s.next_stage}`); await refresh(); } catch (e) { err(e); } };
  const upload = async (list: FileList | null) => {
    for (const fl of Array.from(list ?? [])) { try { const m = await api.media.upload(fl, { bucket: "documents" }); setF((x) => (x ? { ...x, docs: [...x.docs, { url: m.url, filename: fl.name, name: fl.name }] } : x)); } catch (e) { err(e); } }
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const Fld = ({ label, children, adv }: { label: string; children: React.ReactNode; adv?: boolean }) => <label className={adv ? "fld adv" : "fld"}><span>{label}</span>{children}</label>;
  const cost = f ? n(f.freight) + n(f.duty) + n(f.vat_ait) + n(f.cnf) + n(f.transport) + n(f.other) : 0;
  return (
    <>
      <Header eyebrow="Procurement" title="Import shipments" text="Track every imported order from LC to your warehouse. Costs you add here go into the true purchase price.">
        {d?.can_edit && <button className="btn pri" type="button" onClick={() => { setMore(false); setF(blank()); }}><Plus size={15} /> New shipment</button>}
      </Header>
      <Steps items={["Open the LC and add the shipment", "Update the stage as it moves", "Add freight, duty, C&F costs", "Receive the goods in Goods Receiving"]} />
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <div className="stack" style={{ gap: 12 }}>
          {d.rows.map((s) => (
            <div className="card" key={s.id}>
              <div className="ch"><h3>{s.number} · {s.supplier} · {s.po_number}</h3><div className="row" style={{ gap: 8 }}>{flagPill(s.eta_flag, s.eta_days)}<span className="b b-navy">{s.stage}</span></div></div>
              <div className="steps" style={{ marginBottom: 10 }}>{d.stages.map((st, i) => { const idx = d.stages.indexOf(s.stage); return <div key={st} className={`st${i <= idx && s.stage !== "Delivered" || s.stage === "Delivered" ? (i <= idx ? " done" : "") : ""}${i === idx + 1 && s.stage !== "Delivered" ? " now" : ""}`}>{st}<small>{s.stage_dates[st as keyof typeof s.stage_dates] ? new Date(s.stage_dates[st as keyof typeof s.stage_dates]!).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : ""}</small></div>; })}</div>
              <div className="row" style={{ gap: 18, flexWrap: "wrap" }}>
                <span><small className="muted">LC</small><br /><b>{s.lc_number ?? "—"}</b>{s.lc_flag === "warn" || s.lc_flag === "expired" ? <small style={{ display: "block", color: "var(--red)" }}>{s.lc_flag === "expired" ? "LC expired" : `LC ends in ${s.lc_days} days`}</small> : null}</span>
                <span><small className="muted">Items</small><br />{s.products || "—"}</span>
                <span><small className="muted">Route</small><br />{s.port_from ?? "—"} → {s.port_to ?? "—"}</span>
                <span><small className="muted">ETA</small><br />{s.eta ?? "—"}</span>
                <span><small className="muted">Goods value</small><br />{bdt(s.po_amount)}</span>
                <span><small className="muted">Shipping costs</small><br />{s.cost_total ? bdt(s.cost_total) : "—"}</span>
              </div>
              {d.can_edit && (
                <div className="row" style={{ gap: 8, marginTop: 12, justifyContent: "flex-end" }}>
                  <button className="btn" type="button" onClick={() => { setMore(true); setF(fromShip(s)); }}>Details and costs</button>
                  {s.next_stage && <button className="btn pri" type="button" onClick={() => advance(s)}>Move to “{s.next_stage}”</button>}
                </div>
              )}
            </div>
          ))}
          {!d.rows.length && <div className="card muted">No shipments yet. Click “New shipment” and choose the purchase order.</div>}
        </div>
      )}
      {f && d && (
        <Dialog open onOpenChange={(o) => !o && setF(null)}>
          <DialogContent style={{ maxWidth: 760, maxHeight: "92vh", overflowY: "auto" }}>
            <DialogHeader><DialogTitle>{f.id ? "Shipment details" : "New shipment"}</DialogTitle><DialogDescription>{f.id ? "Update LC, shipping papers and costs." : "Choose the purchase order and enter the LC."}</DialogDescription></DialogHeader>
            {!f.id && <Fld label="Purchase order *"><select className="in" value={f.po_id} onChange={(e) => set("po_id", e.target.value)}><option value="">Choose…</option>{d.pos.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Fld>}
            <MoreToggle more={more} onToggle={() => setMore((m) => !m)} simple="Simple: LC number, bank, expiry, ETA. Papers, ports and costs are under more options." />
            <div className={more ? "show-adv" : "hide-adv"}>
              <h4 style={{ margin: "6px 0" }}>LC (letter of credit)</h4>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
                <Fld label="LC number"><input className="in" value={f.lc_number} onChange={(e) => set("lc_number", e.target.value)} /></Fld>
                <Fld label="Bank"><input className="in" value={f.lc_bank} onChange={(e) => set("lc_bank", e.target.value)} /></Fld>
                <Fld label="LC expiry date"><input className="in" type="date" value={f.lc_expiry} onChange={(e) => set("lc_expiry", e.target.value)} /></Fld>
                <Fld label="Expected arrival (ETA)"><input className="in" type="date" value={f.eta} onChange={(e) => set("eta", e.target.value)} /></Fld>
                <Fld label="LC amount" adv><input className="in" inputMode="decimal" value={f.lc_amount} onChange={(e) => set("lc_amount", e.target.value.replace(/[^\d.]/g, ""))} /></Fld>
                <Fld label="LC open date" adv><input className="in" type="date" value={f.lc_open_date} onChange={(e) => set("lc_open_date", e.target.value)} /></Fld>
              </div>
              <div className="adv">
                <h4 style={{ margin: "14px 0 6px" }}>Shipping papers</h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10 }}>
                  <Fld label="Invoice no."><input className="in" value={f.invoice_no} onChange={(e) => set("invoice_no", e.target.value)} /></Fld>
                  <Fld label="BL / AWB no."><input className="in" value={f.bl_no} onChange={(e) => set("bl_no", e.target.value)} /></Fld>
                  <Fld label="Vessel / flight"><input className="in" value={f.vessel} onChange={(e) => set("vessel", e.target.value)} /></Fld>
                  <Fld label="From port"><input className="in" value={f.port_from} onChange={(e) => set("port_from", e.target.value)} /></Fld>
                  <Fld label="To port"><input className="in" value={f.port_to} onChange={(e) => set("port_to", e.target.value)} /></Fld>
                  <Fld label="Departure (ETD)"><input className="in" type="date" value={f.etd} onChange={(e) => set("etd", e.target.value)} /></Fld>
                </div>
                <h4 style={{ margin: "14px 0 6px" }}>Costs (BDT) <small className="muted">· total {bdt(cost)}</small></h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
                  {([["freight", "Freight"], ["duty", "Customs duty"], ["vat_ait", "VAT / AIT"], ["cnf", "C&F"], ["transport", "Transport"], ["other", "Other"]] as const).map(([k, l]) => <Fld key={k} label={l}><input className="in" inputMode="decimal" value={f[k]} onChange={(e) => set(k, e.target.value.replace(/[^\d.]/g, ""))} /></Fld>)}
                </div>
                <p className="muted" style={{ marginTop: 6 }}>These costs are added to the purchase order, so the real purchase price per item includes them.</p>
                <h4 style={{ margin: "14px 0 6px" }}>Documents (LC copy, invoice, BL, packing list)</h4>
                <input ref={file} type="file" accept=".pdf,image/*" multiple hidden onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  {f.docs.map((dd) => <span key={dd.url} className="b b-navy">{dd.filename}<button type="button" aria-label="Remove" style={{ marginLeft: 6 }} onClick={() => set("docs", f.docs.filter((x) => x.url !== dd.url))}>×</button></span>)}
                  <button className="btn" type="button" onClick={() => file.current?.click()}>+ Attach file</button>
                </div>
                <Fld label="Notes"><input className="in" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Fld>
              </div>
            </div>
            <DialogFooter style={{ marginTop: 14 }}><button className="btn" type="button" onClick={() => setF(null)}>Cancel</button><button className="btn pri" type="button" disabled={save.isPending || (!f.id && !f.po_id)} onClick={() => save.mutate(f)}>{save.isPending ? "Saving…" : "Save shipment"}</button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
