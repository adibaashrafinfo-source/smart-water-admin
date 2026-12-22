import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { Failed, Header, Loading } from "@/components/accounts/common";
import { Steps } from "@/components/common/Easy";

type Req = NonNullable<Awaited<ReturnType<typeof api.procurement.requests>>>["rows"][number];
const tone = (s: string) => (s === "Approved" ? "b-ok" : s === "Pending" ? "b-warn" : s === "Ordered" ? "b-navy" : "b-red");

interface Line { product_id: string; name: string; qty: string }

export function ProcRequests() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState<Req | null>(null);
  const q = useQuery({ queryKey: ["procurement", "requests", status], queryFn: () => api.procurement.requests(status ? { status } : {}) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["procurement"] });
  const decide = async (r: Req, approve: boolean) => {
    const note = approve ? "" : window.prompt("Why not? (optional)") ?? "";
    try { await api.procurement.requestDecide({ id: r.id, approve, note }); toast.success(approve ? `${r.number} approved` : `${r.number} rejected`); await refresh(); } catch (e) { err(e); }
  };
  const d = q.data;
  return (
    <>
      <Header eyebrow="Procurement" title="Purchase requests" text="Ask for what you need. Once approved, the buyer turns it into an order.">
        <button className="btn pri" type="button" onClick={() => setOpen(true)}><Plus size={15} /> New request</button>
      </Header>
      <Steps items={["Write what you need and what it is for", "Store manager or admin approves", "Buyer makes the purchase order"]} />
      <div className="row" style={{ gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {["", "Pending", "Approved", "Ordered", "Rejected"].map((s) => <button key={s} type="button" className={`btn${status === s ? " pri" : ""}`} onClick={() => setStatus(s)}>{s || "All"}</button>)}
      </div>
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <div className="stack" style={{ gap: 12 }}>
          {d.rows.map((r) => (
            <div className="card" key={r.id}>
              <div className="ch"><h3>{r.number} · {r.for_label}</h3><div className="row" style={{ gap: 8 }}>{r.urgency === "Urgent" && <span className="b b-red">Urgent</span>}<span className={`b ${tone(r.status)}`}>{r.status}</span></div></div>
              <p className="muted" style={{ margin: "0 0 8px" }}>Asked by {r.requester_name}{r.needed_by ? ` · needed by ${r.needed_by}` : ""}{r.note ? ` · ${r.note}` : ""}</p>
              <table className="tbl tight"><thead><tr><th>Item</th><th className="num">Quantity</th></tr></thead><tbody>{r.lines.map((l) => <tr key={l.id}><td>{l.name}</td><td className="num">{l.qty} {l.unit}</td></tr>)}</tbody></table>
              {r.decided_by && <p className="muted" style={{ marginTop: 8 }}>{r.status === "Rejected" ? "Rejected" : "Approved"} by {r.decided_by}{r.decision_note ? `: ${r.decision_note}` : ""}{r.po_number ? ` · Order ${r.po_number}` : ""}</p>}
              <div className="row" style={{ gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
                {r.status === "Pending" && d.can_decide && <><button className="btn" type="button" onClick={() => decide(r, false)}>Reject</button><button className="btn pri" type="button" onClick={() => decide(r, true)}>Approve</button></>}
                {r.status === "Approved" && d.can_order && <button className="btn pri" type="button" onClick={() => setOrder(r)}>Make purchase order</button>}
                {r.status === "Ordered" && <button className="btn" type="button" onClick={() => nav({ to: "/admin/procurement/orders" })}>Open orders</button>}
              </div>
            </div>
          ))}
          {!d.rows.length && <div className="card muted">No requests{status ? ` that are ${status.toLowerCase()}` : " yet"}. Click “New request”.</div>}
        </div>
      )}
      {open && <NewRequest onClose={() => setOpen(false)} onDone={refresh} />}
      {order && <ToPo req={order} onClose={() => setOrder(null)} onDone={async (hint) => { await refresh(); await qc.invalidateQueries({ queryKey: ["inventory"] }); toast.success(hint); nav({ to: "/admin/procurement/orders" }); }} />}
    </>
  );
}

function NewRequest({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const meta = useQuery({ queryKey: ["procurement", "request-meta"], queryFn: () => api.procurement.requestMeta(), staleTime: 60_000 });
  const low = useQuery({ queryKey: ["procurement", "low-stock"], queryFn: () => api.procurement.lowStock() });
  const [forLabel, setForLabel] = useState("Stock");
  const [project, setProject] = useState("");
  const [needed, setNeeded] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([{ product_id: "", name: "", qty: "1" }]);
  const save = useMutation({
    mutationFn: () => api.procurement.requestSave({ for_label: forLabel, ...(project ? { project_id: project } : {}), ...(needed ? { needed_by: needed } : {}), urgency: urgent ? "Urgent" : "Normal", note, lines: lines.map((l) => ({ ...(l.product_id ? { product_id: l.product_id } : { name: l.name }), qty: Number(l.qty) })) }),
    onSuccess: async (r) => { toast.success(`${r.number} sent for approval`); await onDone(); onClose(); },
    onError: err,
  });
  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent style={{ maxWidth: 680, maxHeight: "92vh", overflowY: "auto" }}>
        <DialogHeader><DialogTitle>New purchase request</DialogTitle><DialogDescription>Say what you need and what it is for.</DialogDescription></DialogHeader>
        <div style={{ display: "grid", gap: 10 }}>
          <label className="fld"><span>What is it for?</span><select className="in" value={project} onChange={(e) => { setProject(e.target.value); if (e.target.value) setForLabel(""); else setForLabel("Stock"); }}><option value="">Stock (shop / warehouse)</option>{meta.data?.projects.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <b>Items</b>
          {lines.map((l, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 90px 34px", gap: 8, alignItems: "end" }}>
              <label className="fld"><span>Item</span><select className="in" value={l.product_id} onChange={(e) => setLine(i, { product_id: e.target.value })}><option value="">Choose a product…</option>{meta.data?.products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}</select></label>
              <label className="fld"><span>Qty</span><input className="in" inputMode="numeric" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value.replace(/\D/g, "") })} /></label>
              <button className="btn" type="button" aria-label="Remove" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className="btn" type="button" onClick={() => setLines([...lines, { product_id: "", name: "", qty: "1" }])}>+ Add item</button>
            {!!low.data?.length && <button className="btn" type="button" onClick={() => setLines(low.data!.map((x) => ({ product_id: x.product_id, name: x.name, qty: String(x.suggested) })))}>Fill from low stock ({low.data.length})</button>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label className="fld"><span>Needed by</span><input className="in" type="date" value={needed} onChange={(e) => setNeeded(e.target.value)} /></label>
            <label className="fld"><span>Urgent?</span><select className="in" value={urgent ? "1" : "0"} onChange={(e) => setUrgent(e.target.value === "1")}><option value="0">Normal</option><option value="1">Urgent</option></select></label>
          </div>
          <label className="fld"><span>Note (optional)</span><input className="in" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        </div>
        <DialogFooter style={{ marginTop: 14 }}><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={save.isPending || !lines.some((l) => l.product_id && Number(l.qty) > 0)} onClick={() => save.mutate()}>{save.isPending ? "Sending…" : "Send request"}</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ToPo({ req, onClose, onDone }: { req: Req; onClose: () => void; onDone: (hint: string) => Promise<unknown> }) {
  const meta = useQuery({ queryKey: ["procurement", "request-meta"], queryFn: () => api.procurement.requestMeta(), staleTime: 60_000 });
  const [supplier, setSupplier] = useState("");
  const [type, setType] = useState<"Import" | "Local">("Import");
  const [prices, setPrices] = useState<Record<string, string>>({});
  const lines = req.lines.filter((l) => l.product_id);
  const total = lines.reduce((a, l) => a + l.qty * (Number(prices[l.id]) || 0), 0);
  const save = useMutation({
    mutationFn: () => api.procurement.requestToPo({ id: req.id, supplier_id: supplier, po_type: type, prices: Object.fromEntries(lines.map((l) => [l.id, Number(prices[l.id]) || 0])) }),
    onSuccess: (r) => onDone(r.approval === "Pending" ? `${r.po_number} made. It is above the limit, so an admin must approve it.` : `${r.po_number} made from ${req.number}`),
    onError: err,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Purchase order from {req.number}</DialogTitle><DialogDescription>Choose the supplier and the price for each item.</DialogDescription></DialogHeader>
        <div style={{ display: "grid", gap: 10 }}>
          <label className="fld"><span>Supplier</span><select className="in" value={supplier} onChange={(e) => { setSupplier(e.target.value); const s = meta.data?.suppliers.find((x) => x.id === e.target.value); if (s) setType(s.type === "Local" ? "Local" : "Import"); }}><option value="">Choose…</option>{meta.data?.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          {lines.map((l) => <label className="fld" key={l.id}><span>{l.name} × {l.qty} · price each (BDT)</span><input className="in" inputMode="decimal" value={prices[l.id] ?? ""} onChange={(e) => setPrices({ ...prices, [l.id]: e.target.value.replace(/[^\d.]/g, "") })} /></label>)}
          <b>Total BDT {total.toLocaleString("en-IN")}</b>
        </div>
        <DialogFooter style={{ marginTop: 14 }}><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={save.isPending || !supplier || lines.some((l) => !(Number(prices[l.id]) > 0))} onClick={() => save.mutate()}>{save.isPending ? "Making…" : "Make order"}</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
