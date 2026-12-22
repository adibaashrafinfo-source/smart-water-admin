import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { Failed, Header, Loading } from "@/components/accounts/common";
import { Steps } from "@/components/common/Easy";

type Row = NonNullable<Awaited<ReturnType<typeof api.procurement.receiving>>>["rows"][number];

export function ProcReceiving() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["procurement", "receiving"], queryFn: () => api.procurement.receiving() });
  const [po, setPo] = useState<Row | null>(null);
  const [wh, setWh] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [docs, setDocs] = useState<{ name: string; url: string }[]>([]);
  const [up, setUp] = useState(false);
  const d = q.data;
  const open = (r: Row) => { setDocs([]); setPo(r); setWh(d?.warehouses[0]?.id ?? ""); setQty(Object.fromEntries(r.lines.map((l) => [l.line_id, String(l.left)]))); };
  const tracked = po?.lines.some((l) => l.tracking !== "none");
  async function receive() {
    if (!po) return;
    setBusy(true);
    try {
      const r = await api.purchases.receiveGoods({ id: po.id, warehouse_id: wh, ...(docs.length ? { docs } : {}), lines: po.lines.map((l) => ({ line_id: l.line_id, qty: Math.min(l.left, Number(qty[l.line_id]) || 0) })).filter((l) => l.qty > 0) });
      toast.success(`${r.grn_number} saved. Stock updated.`);
      setPo(null);
      await qc.invalidateQueries({ queryKey: ["procurement"] }); await qc.invalidateQueries({ queryKey: ["inventory"] });
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <>
      <Header eyebrow="Procurement" title="Goods receiving" text="When the goods reach the warehouse, count them here. Stock and the true purchase price update on their own." />
      <Steps items={["Pick the order that arrived", "Type how many you received", "Save: stock goes up and a GRN number is made"]} />
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <>
          <div className="stack" style={{ gap: 12 }}>
            {d.rows.map((r) => (
              <div className="card" key={r.id}>
                <div className="ch"><h3>{r.number} · {r.supplier}</h3><div className="row" style={{ gap: 8 }}>{r.shipment && <span className="b b-navy">{r.shipment.stage}</span>}<span className="b b-gray">{r.status}</span></div></div>
                <p className="muted" style={{ margin: "0 0 8px" }}>{r.expected ? `Expected ${r.expected}` : "No expected date"}{r.shipment?.eta ? ` · ship ETA ${r.shipment.eta}` : ""}</p>
                <table className="tbl tight"><thead><tr><th>Item</th><th className="num">Ordered</th><th className="num">Already received</th><th className="num">Still to come</th></tr></thead>
                  <tbody>{r.lines.map((l) => <tr key={l.line_id}><td>{l.name}<small style={{ display: "block" }} className="muted">{l.sku}</small></td><td className="num">{l.ordered}</td><td className="num">{l.received}</td><td className="num"><b>{l.left}</b></td></tr>)}</tbody></table>
                <div className="row" style={{ justifyContent: "flex-end", marginTop: 10, gap: 10, alignItems: "center" }}>
                  {r.blocked && <span className="b b-warn">{r.blocked}</span>}
                  {d.can_receive && <button className="btn pri" type="button" disabled={!!r.blocked} onClick={() => open(r)}>Receive goods</button>}
                </div>
              </div>
            ))}
            {!d.rows.length && <div className="card muted">Nothing is waiting to be received.</div>}
          </div>
          {d.grns.length > 0 && (
            <div className="card" style={{ marginTop: 16 }}>
              <div className="ch"><h3>Recently received</h3></div>
              <table className="tbl tight"><thead><tr><th>GRN</th><th>Order</th><th>Supplier</th><th>Warehouse</th><th>Date</th><th>By</th><th>Documents</th></tr></thead>
                <tbody>{d.grns.map((g) => <tr key={g.number}><td><b>{g.number}</b></td><td>{g.po_number}</td><td>{g.supplier}</td><td>{g.warehouse}</td><td>{new Date(g.at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</td><td>{g.by}</td><td>{g.docs.length ? g.docs.map((x) => <button key={x.url} type="button" className="lnk" style={{ display: "block" }} onClick={async () => { const u = await api.media.resolve({ url: x.url }); if (u) window.open(u, "_blank"); }}>{x.name}</button>) : <span className="muted">–</span>}</td></tr>)}</tbody></table>
            </div>
          )}
        </>
      )}
      {po && d && (
        <Dialog open onOpenChange={(o) => !o && setPo(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>Receive {po.number}</DialogTitle><DialogDescription>Type what actually arrived. You can receive part now and the rest later.</DialogDescription></DialogHeader>
            <div style={{ display: "grid", gap: 10 }}>
              <label className="fld"><span>Put into warehouse</span><select className="in" value={wh} onChange={(e) => setWh(e.target.value)}>{d.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
              {po.lines.map((l) => <label className="fld" key={l.line_id}><span>{l.name} · received now (max {l.left})</span><input className="in" inputMode="numeric" value={qty[l.line_id] ?? ""} onChange={(e) => setQty({ ...qty, [l.line_id]: e.target.value.replace(/\D/g, "") })} /></label>)}
              <div className="fld"><span>Attach documents (supplier invoice, challan, packing list, photos)</span>
                {docs.map((x) => <div key={x.url} className="doc-file"><span style={{ fontSize: 13 }}>{x.name}</span><button type="button" className="lnk" aria-label={`Remove ${x.name}`} onClick={() => setDocs(docs.filter((y) => y.url !== x.url))}>×</button></div>)}
                <label className="btn sm" style={{ cursor: "pointer", alignSelf: "flex-start" }}>{up ? "Uploading…" : "+ Attach file"}<input type="file" hidden accept=".pdf,image/*" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setUp(true); try { const m = await api.media.upload(f, { bucket: "documents" }); setDocs((x) => [...x, { name: f.name, url: m.url ?? "" }]); } catch (er) { err(er); } finally { setUp(false); } }} /></label>
              </div>
              {tracked && <p className="muted">Some items use serial numbers or batches. Enter those from <Link className="lnk" to="/admin/procurement/orders">Purchase orders</Link> to record them.</p>}
            </div>
            <DialogFooter style={{ marginTop: 14 }}><button className="btn" type="button" onClick={() => setPo(null)}>Cancel</button><button className="btn pri" type="button" disabled={busy || !wh || !po.lines.some((l) => Number(qty[l.line_id]) > 0)} onClick={receive}>{busy ? "Saving…" : "Save receiving"}</button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
