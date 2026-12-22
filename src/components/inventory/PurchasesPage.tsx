import { useMemo, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Truck, TrendingUp, Clock, Check } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import type { PurchaseView } from "@/api/mock/stock";
import { formatLakh } from "@/lib/rules/money";
import { landedCost, shortLakh, type LandedMode } from "@/lib/rules/stock";
import { SideDrawer } from "@/components/admin/overlays";
import { useAuth } from "@/hooks/useAuth";
import { MoreToggle } from "@/components/common/Easy";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "./ProductsPage";

const metaOptions = { queryKey: ["inventory", "purchases", "meta"], queryFn: () => api.purchases.meta() };
const listOptions = { queryKey: ["inventory", "purchases", "list"], queryFn: () => api.purchases.list() };
const summaryOptions = { queryKey: ["inventory", "purchases", "summary"], queryFn: () => api.purchases.summary() };
const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");
const short = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "");

const TONE: Record<string, string> = { Draft: "b-gray", "PO raised": "b-gray", Shipped: "b-navy", "At customs": "b-warn", "Part received": "b-teal", Received: "b-ok", "Received, paid": "b-ok", Cancelled: "b-red" };
export const poPill = (s: string) => <span className={`b ${TONE[s] ?? "b-gray"}`}>{s}</span>;

export function PurchasesPage({ prefill }: { prefill?: { product_id: string; qty: number; supplier_id?: string | undefined } | undefined } = {}) {
  const { data: meta } = useSuspenseQuery(metaOptions);
  const { data: list } = useSuspenseQuery(listOptions);
  const { data: sum } = useSuspenseQuery(summaryOptions);
  const client = useQueryClient();
  const refresh = async () => { await client.invalidateQueries({ queryKey: ["inventory"] }); await client.invalidateQueries({ queryKey: ["procurement"] }); };
  const [tab, setTab] = useState("All");
  const [selId, setSelId] = useState(() => (list.find((p) => p.number === "PO-0044") ?? list.find((p) => ["At customs", "Shipped", "Part received", "PO raised"].includes(p.status)) ?? list[0])?.id ?? "");
  const [newOpen, setNewOpen] = useState(!!prefill);
  const [pay, setPay] = useState<{ supplier_id?: string; purchase_id?: string } | null>(null);
  const sel = list.find((p) => p.id === selId) ?? list[0];

  const rows = list.filter((p) => tab === "All" || (tab === "Unpaid" ? p.outstanding > 0 && p.status !== "Cancelled" : p.po_type === tab));

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">07 · Purchases and Landed Cost</div>
          <h1>Buy, receive, and know the true cost</h1>
          <p>Order from a supplier, receive the goods into a warehouse, and pay the supplier. Freight and customs are added to the cost for you.</p>
        </div>
        <div className="acts">
          {meta.can_pay && <button className="btn" type="button" onClick={() => setPay({})}>Pay supplier</button>}
          <button className="btn pri" type="button" onClick={() => setNewOpen(true)}>+ New purchase order</button>
        </div>
      </div>

      <section className="g4">
        <div className="card kpi"><div className="l">Open purchase orders<span className="ico t-navy"><FileText className="i" /></span></div><div className="v">{sum.open}</div><div className="d">{sum.open_import} import, {sum.open_local} local</div></div>
        <div className="card kpi"><div className="l">Goods in transit<span className="ico t-teal"><Truck className="i" /></span></div><div className="v">{sum.in_transit}</div><div className="d">{sum.at_customs} at customs</div></div>
        <div className="card kpi"><div className="l">Purchases, 30 days<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v">BDT {shortLakh(sum.purchases_30)}</div><div className="d">Goods value</div></div>
        <div className="card kpi"><div className="l">Payable to suppliers<span className="ico t-red"><Clock className="i" /></span></div><div className="v">BDT {shortLakh(sum.payable)}</div><div className="d">{sum.next_due_days === undefined ? "Nothing due" : sum.next_due_days === 0 ? "Next due today" : `Next due in ${sum.next_due_days} days`}</div></div>
      </section>

      {sel && <Tracker po={sel} onDone={refresh} />}

      {sel && (
        <div className="split">
          <Landed key={`${sel.id}-${sel.allocation}`} po={sel} onDone={refresh} />
          <div className="stack narrow">
            {meta.can_receive && <Receive key={`${sel.id}-${sel.grns.length}`} po={sel} warehouses={meta.warehouses} onDone={refresh} />}
            <section className="card">
              <div className="ch"><h3>Payable to suppliers</h3></div>
              <ul className="rows">
                {sum.payables.map((p) => (
                  <li key={p.id} style={meta.can_pay ? { cursor: "pointer" } : undefined} onClick={() => meta.can_pay && setPay({ supplier_id: p.supplier_id, purchase_id: p.id })}>
                    <div className="g"><b>{p.supplier}</b><small>{p.number}{p.due_date ? ` · due ${short(p.due_date)}` : ""}</small></div><b>{shortLakh(p.amount)}</b>
                  </li>
                ))}
                {!sum.payables.length && <li className="muted">Nothing owed to suppliers.</li>}
              </ul>
            </section>
          </div>
        </div>
      )}

      <section className="card">
        <div className="ch">
          <h3>Purchase orders</h3>
          <div className="tabs" role="tablist">{["All", "Import", "Local", "Unpaid"].map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>
        </div>
        <div className="scroll">
          <table className="tbl tight" style={{ minWidth: 680 }}>
            <thead><tr><th>PO</th><th>Supplier</th><th>Type</th><th>Date</th><th className="num">Amount</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} style={{ cursor: "pointer", background: p.id === sel?.id ? "var(--navy-l)" : undefined }} onClick={() => { setSelId(p.id); window.scrollTo({ top: 300, behavior: "smooth" }); }}>
                  <td><b>{p.number}</b></td><td>{p.supplier}</td><td>{p.po_type}</td><td>{short(p.date)}</td><td className="num">{formatLakh(p.amount)}</td><td>{p.approval?.status === "Pending" ? <span className="b b-warn">Waiting for approval</span> : poPill(p.status)}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 28 }}>No purchase orders here.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <Benefit title="Never sell below your real cost again" items={[["True cost per item", "Freight, duty and C&F spread over each product."], ["Import tracking", "See which orders are shipped, at customs or received."], ["Checked receipts", "Compare what arrived with what was ordered."], ["Supplier dues in order", "Pay on time and keep good terms with suppliers."]]} />

      {newOpen && <NewPo open={newOpen} onOpenChange={setNewOpen} meta={meta} prefill={prefill} onDone={async (id) => { await refresh(); setSelId(id); }} />}
      {pay && <PayDialog open onOpenChange={(o) => !o && setPay(null)} initial={pay} onDone={refresh} />}
    </>
  );
}

function Tracker({ po, onDone }: { po: PurchaseView; onDone: () => Promise<unknown> }) {
  const m = po.milestones;
  const received = ["Received", "Received, paid"].includes(po.status);
  const paid = po.paid >= po.amount;
  const steps: { l: string; d: string; done: boolean }[] = [
    { l: "PO raised", d: short(m.raised) || "—", done: !!m.raised },
    { l: "Shipped", d: short(m.shipped) || (po.po_type === "Local" ? "Local" : "Pending"), done: !!m.shipped },
    { l: "Customs", d: po.po_type === "Local" ? "Not needed" : m.customs ? (short(m.customs) === short(new Date().toISOString()) ? "Today" : short(m.customs)) : "Pending", done: !!m.customs || po.po_type === "Local" && !!m.shipped },
    { l: "Goods received", d: m.received ? `${po.status === "Part received" ? "Part · " : ""}${m.received_wh === "wh-ctg" ? "Chattogram" : "Dhaka"}` : "Dhaka", done: received },
    { l: "Bill paid", d: paid ? short(m.paid) || "Paid" : po.paid ? `${shortLakh(po.paid)} paid` : "Pending", done: paid },
  ];
  const nowIdx = steps.findIndex((s) => !s.done);
  const name = po.landed.lines.length === 1 ? po.landed.lines[0]!.name.replace(/membrane$/, "membranes") : `${po.landed.lines.length} items`;
  const { hasRole } = useAuth();
  const isAdmin = hasRole("admin");
  async function decide(approve: boolean) {
    const note = approve ? "" : window.prompt("Why is it rejected? (optional)") ?? "";
    try { await api.procurement.decidePo({ id: po.id, approve, note }); toast.success(approve ? `${po.number} approved` : `${po.number} rejected`); await onDone(); } catch (e) { err(e); }
  }
  async function mark(status: "Shipped" | "At customs") {
    try { await api.purchases.update({ id: po.id, status }); toast.success(`${po.number} marked ${status}`); await onDone(); } catch (e) { err(e); }
  }
  return (
    <section className="card">
      <div className="ch">
        <h3>{po.number} · {po.supplier} · {name}</h3>
        <div className="row" style={{ gap: 8 }}>
          {po.status === "PO raised" && <button className="btn sm" type="button" onClick={() => mark("Shipped")}>Mark shipped</button>}
          {po.status === "Shipped" && po.po_type === "Import" && <button className="btn sm" type="button" onClick={() => mark("At customs")}>Mark at customs</button>}
          {poPill(po.status)}
        </div>
      </div>
      {po.approval?.status === "Pending" && (
        <div className="card" style={{ background: "var(--warn-l)", borderColor: "var(--warn-l)", color: "var(--warn)", fontWeight: 500, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <span>This order is above BDT {po.approval.limit.toLocaleString("en-IN")} and waits for admin approval (asked by {po.approval.requested_by}). It cannot be shipped, received or paid yet.</span>
          {isAdmin && <div className="row"><button className="btn" type="button" onClick={() => void decide(false)}>Reject</button><button className="btn pri" type="button" onClick={() => void decide(true)}>Approve</button></div>}
        </div>
      )}
      {po.approval?.status === "Approved" && po.approval.decided_by && <p className="muted" style={{ margin: "0 0 8px" }}>Approved by {po.approval.decided_by}</p>}
      {po.approval?.status === "Rejected" && <p className="muted" style={{ margin: "0 0 8px" }}>Rejected by {po.approval.decided_by}{po.approval.note ? `: ${po.approval.note}` : ""}</p>}
      <div className="steps">{steps.map((s, i) => <div key={s.l} className={`st${s.done ? " done" : i === nowIdx ? " now" : ""}`}>{s.l}<small>{s.d}</small></div>)}</div>
    </section>
  );
}

function Landed({ po, onDone }: { po: PurchaseView; onDone: () => Promise<unknown> }) {
  const [mode, setMode] = useState<LandedMode>(po.allocation);
  const [ch, setCh] = useState({ freight: String(po.charges.freight), customs: String(po.charges.customs), cnf: String(po.charges.cnf), other: String(po.charges.other) });
  const [edit, setEdit] = useState(false);
  const charges = { freight: Number(ch.freight) || 0, customs: Number(ch.customs) || 0, cnf: Number(ch.cnf) || 0, other: Number(ch.other) || 0 };
  const calc = useMemo(() => landedCost(po.lines, charges, mode), [po.lines, charges.freight, charges.customs, charges.cnf, charges.other, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = calc.lines[0];
  async function save(next = mode) {
    try { await api.purchases.applyLanded({ id: po.id, charges, allocation: next }); toast.success("Landed cost saved"); setEdit(false); await onDone(); } catch (e) { err(e); }
  }
  const qtyTotal = po.lines.reduce((a, l) => a + l.qty, 0);
  const rowsC: [keyof typeof ch, string][] = [["freight", "Sea and air freight"], ["customs", "Customs duty and taxes"], ["cnf", "C&F agent and port charges"], ["other", "Other charges"]];
  return (
    <section className="card wide">
      <div className="ch">
        <h3>Landed cost calculation</h3>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="b b-teal" style={{ border: 0, cursor: "pointer" }} title="Switch allocation" onClick={() => { const n = mode === "value" ? "quantity" : "value"; setMode(n); void save(n); }}>Spread by {mode}</button>
          {!edit ? <button className="btn sm" type="button" onClick={() => setEdit(true)}>Edit charges</button> : <button className="btn sm nv" type="button" onClick={() => save()}>Save</button>}
        </div>
      </div>
      <div className="scroll">
        <table className="tbl tight" style={{ minWidth: 560 }}>
          <thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Supplier price</th><th className="num">Landed add-on</th><th className="num">Purchase price</th><th className="num">Total</th></tr></thead>
          <tbody>{calc.lines.map((l, i) => { const v = po.landed.lines[i]!; return <tr key={v.line_id}><td><b>{v.name}</b><div className="muted">{v.sku}</div></td><td className="num">{l.qty}</td><td className="num">{formatLakh(l.supplier_price)}</td><td className="num">+ {formatLakh(l.addon)}</td><td className="num"><b>{formatLakh(l.purchase_price)}</b></td><td className="num">{formatLakh(l.total)}</td></tr>; })}</tbody>
        </table>
      </div>
      <ul className="rows" style={{ marginTop: 14 }}>
        <li><div className="g">Goods value{po.lines.length === 1 ? ` (${qtyTotal} × ${formatLakh(po.lines[0]!.supplier_price)})` : ""}</div><b>{formatLakh(calc.goods_value)}</b></li>
        {rowsC.filter(([k]) => edit || charges[k]).map(([k, l]) => (
          <li key={k}><div className="g">{l}</div>{edit ? <input className="in" aria-label={l} style={{ maxWidth: 140, minHeight: 34, textAlign: "right" }} inputMode="decimal" value={ch[k]} onChange={(e) => setCh({ ...ch, [k]: e.target.value })} /> : <b>+ {formatLakh(charges[k])}</b>}</li>
        ))}
        <li><div className="g" style={{ color: "var(--navy)", fontWeight: 700 }}>Total landed cost</div><b style={{ color: "var(--navy)" }}>{formatLakh(calc.total)}</b></li>
      </ul>
      {first && (
        <div className="b-teal" style={{ marginTop: 16, padding: "14px 16px", borderRadius: 12, display: "flex", gap: 10, alignItems: "flex-start" }}>
          <Check className="i" style={{ flex: "none", marginTop: 2 }} />
          <span>On receipt, the new purchase price{po.lines.length === 1 ? ` of BDT ${formatLakh(first.purchase_price)}` : "s"} {po.lines.length === 1 ? "is" : "are"} saved on the product and the margin updates everywhere.</span>
        </div>
      )}
    </section>
  );
}

function Receive({ po, warehouses, onDone }: { po: PurchaseView; warehouses: { id: string; name: string }[]; onDone: () => Promise<unknown> }) {
  const open = po.landed.lines.filter((l) => l.qty - l.received_qty > 0);
  const [wh, setWh] = useState(warehouses[0]!.id);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(open.map((l) => [l.line_id, String(l.qty - l.received_qty)])));
  const [serials, setSerials] = useState<Record<string, string>>({});
  const [batch, setBatch] = useState<Record<string, { no: string; exp: string }>>({});
  const [busy, setBusy] = useState(false);
  const closed = ["Received", "Received, paid", "Cancelled", "Draft"].includes(po.status);
  async function confirm() {
    setBusy(true);
    try {
      const r = await api.purchases.receiveGoods({
        id: po.id, warehouse_id: wh,
        lines: open.map((l) => ({ line_id: l.line_id, qty: Number(qty[l.line_id] ?? 0), serials: (serials[l.line_id] ?? "").split(/[\s,]+/).filter(Boolean), batch_no: batch[l.line_id]?.no || undefined, expiry_date: batch[l.line_id]?.exp || undefined })),
      });
      toast.success(`${r.grn_number} created · ${po.number} ${r.purchase.status.toLowerCase()}`);
      await onDone();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <section className="card">
      <div className="ch"><h3>Receive goods (GRN)</h3>{po.grns.length > 0 && <span className="muted">{po.grns.map((g) => g.number).join(", ")}</span>}</div>
      {closed ? <p className="muted">{po.number} is {po.status.toLowerCase()}. Nothing left to receive.</p> : (
        <div className="stack" style={{ gap: 12 }}>
          <div className="fld"><label htmlFor="grn-wh">Receive into</label><select id="grn-wh" className="in" value={wh} onChange={(e) => setWh(e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
          {open.map((l) => {
            const left = l.qty - l.received_qty;
            return (
              <div key={l.line_id} className="stack" style={{ gap: 10 }}>
                <div className="fld"><label htmlFor={`grn-q-${l.line_id}`}>Quantity received{open.length > 1 ? ` · ${l.name}` : ""}</label>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}><input id={`grn-q-${l.line_id}`} className="in" inputMode="numeric" value={qty[l.line_id] ?? ""} onChange={(e) => setQty({ ...qty, [l.line_id]: e.target.value })} /><span className="muted" style={{ whiteSpace: "nowrap" }}>of {left}</span></div>
                </div>
                {l.tracking === "serial" && <div className="fld"><label htmlFor={`grn-s-${l.line_id}`}>Serial numbers</label><input id={`grn-s-${l.line_id}`} className="in" placeholder={`Scan or paste ${qty[l.line_id] || left} serials`} value={serials[l.line_id] ?? ""} onChange={(e) => setSerials({ ...serials, [l.line_id]: e.target.value })} /></div>}
                {l.tracking === "batch_expiry" && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div className="fld"><label htmlFor={`grn-b-${l.line_id}`}>Batch</label><input id={`grn-b-${l.line_id}`} className="in" value={batch[l.line_id]?.no ?? ""} onChange={(e) => setBatch({ ...batch, [l.line_id]: { no: e.target.value, exp: batch[l.line_id]?.exp ?? "" } })} /></div>
                    <div className="fld"><label htmlFor={`grn-e-${l.line_id}`}>Expiry</label><input id={`grn-e-${l.line_id}`} type="date" className="in" value={batch[l.line_id]?.exp ?? ""} onChange={(e) => setBatch({ ...batch, [l.line_id]: { no: batch[l.line_id]?.no ?? "", exp: e.target.value } })} /></div>
                  </div>
                )}
              </div>
            );
          })}
          <button className="btn nv" type="button" disabled={busy || po.status === "PO raised" && po.po_type === "Import"} onClick={confirm}>Confirm receipt</button>
        </div>
      )}
    </section>
  );
}

type Meta = Awaited<ReturnType<typeof api.purchases.meta>>;
function NewPo({ open, onOpenChange, meta, onDone, prefill }: { open: boolean; onOpenChange: (o: boolean) => void; meta: Meta; onDone: (id: string) => Promise<void>; prefill?: { product_id: string; qty: number; supplier_id?: string | undefined } | undefined }) {
  const today = new Date().toISOString().slice(0, 10);
  const pre = prefill ? meta.products.find((p) => p.id === prefill.product_id) : undefined;
  const preSup = prefill?.supplier_id ? meta.suppliers.find((x) => x.id === prefill.supplier_id) : undefined;
  const [f, setF] = useState({ supplier_id: preSup?.id ?? meta.suppliers[0]?.id ?? "", po_type: (preSup?.type === "Local" ? "Local" : "Import") as "Import" | "Local", date: today, expected_date: "", currency_note: "", notes: "", allocation: "value" as LandedMode });
  const [lines, setLines] = useState([pre ? { product_id: pre.id, qty: String(prefill!.qty), supplier_price: pre.supplier_price ? String(pre.supplier_price) : "" } : { product_id: "", qty: "1", supplier_price: "" }]);
  const [ch, setCh] = useState({ freight: "", customs: "", cnf: "", other: "" });
  const [files, setFiles] = useState<{ url: string; filename: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const supplier = meta.suppliers.find((s) => s.id === f.supplier_id);
  const total = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.supplier_price) || 0), 0);
  async function upload(list: FileList | null) {
    for (const file of Array.from(list ?? [])) {
      try { const r = await api.media.upload(file, { bucket: "documents" }); setFiles((x) => [...x, { url: r.url, filename: file.name }]); } catch (e) { err(e); }
    }
  }
  async function save() {
    setBusy(true);
    try {
      const due = new Date(f.date); due.setDate(due.getDate() + (supplier?.terms ?? 30));
      const po = await api.purchases.create({
        ...f, expected_date: f.expected_date || undefined, due_date: due.toISOString().slice(0, 10), attachments: files,
        lines: lines.map((l) => ({ product_id: l.product_id, qty: Number(l.qty), supplier_price: Number(l.supplier_price) })),
        charges: { freight: Number(ch.freight) || 0, customs: Number(ch.customs) || 0, cnf: Number(ch.cnf) || 0, other: Number(ch.other) || 0 },
      });
      toast.success(`${po.number} raised`);
      await onDone(po.id);
      onOpenChange(false);
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <SideDrawer open={open} onOpenChange={onOpenChange} title="New purchase" description="Choose the supplier and what you are buying. Freight, customs and notes are under more options."
      footer={<><button className="btn" type="button" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Raise PO · {formatLakh(total)}</button></>}>
      <div className={`stack ${more ? "show-adv" : "hide-adv"}`} style={{ gap: 12 }}>
        <MoreToggle more={more} onToggle={() => setMore((m) => !m)} simple="Simple: supplier, products, quantity, price." />
        <div className="fld"><label htmlFor="po-s">Supplier</label><select id="po-s" className="in" value={f.supplier_id} onChange={(e) => { const s = meta.suppliers.find((x) => x.id === e.target.value); setF({ ...f, supplier_id: e.target.value, po_type: s?.type === "Local" ? "Local" : "Import" }); }}>{meta.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }} className="po-3">
          <div className="fld adv"><label htmlFor="po-t">Type</label><select id="po-t" className="in" value={f.po_type} onChange={(e) => setF({ ...f, po_type: e.target.value as "Import" | "Local" })}><option>Import</option><option>Local</option></select></div>
          <div className="fld"><label htmlFor="po-d">Date</label><input id="po-d" type="date" className="in" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div className="fld adv"><label htmlFor="po-e">Expected</label><input id="po-e" type="date" className="in" value={f.expected_date} onChange={(e) => setF({ ...f, expected_date: e.target.value })} /></div>
        </div>
        <b>Lines</b>
        {lines.map((l, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "2fr 70px 110px 30px", gap: 6, alignItems: "end" }}>
            <div className="fld"><label htmlFor={`pl-p-${i}`}>Product</label><select id={`pl-p-${i}`} className="in" value={l.product_id} onChange={(e) => { const p = meta.products.find((x) => x.id === e.target.value); setLines(lines.map((x, j) => (j === i ? { ...x, product_id: e.target.value, supplier_price: x.supplier_price || String(p?.supplier_price ?? "") } : x))); }}><option value="">Choose</option>{meta.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
            <div className="fld"><label htmlFor={`pl-q-${i}`}>Qty</label><input id={`pl-q-${i}`} className="in" inputMode="numeric" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} /></div>
            <div className="fld"><label htmlFor={`pl-c-${i}`}>Supplier price</label><input id={`pl-c-${i}`} className="in" inputMode="decimal" value={l.supplier_price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, supplier_price: e.target.value } : x)))} /></div>
            <button className="btn sm" type="button" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <button className="btn sm" type="button" onClick={() => setLines([...lines, { product_id: "", qty: "1", supplier_price: "" }])}>+ Add line</button>
        <div className="fld adv"><label htmlFor="po-cur">Currency note (BDT only; exchange rate text)</label><input id="po-cur" className="in" placeholder="e.g. USD 1 = BDT 122" value={f.currency_note} onChange={(e) => setF({ ...f, currency_note: e.target.value })} /></div>
        <b className="adv">Additional costs (freight, customs…)</b>
        <div className="adv" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {([["freight", "Freight"], ["customs", "Customs"], ["cnf", "C&F"], ["other", "Other"]] as const).map(([k, l]) => <div key={k} className="fld"><label htmlFor={`pc-${k}`}>{l}</label><input id={`pc-${k}`} className="in" inputMode="decimal" value={ch[k]} onChange={(e) => setCh({ ...ch, [k]: e.target.value })} /></div>)}
        </div>
        <div className="fld adv"><label htmlFor="po-al">Allocation</label><select id="po-al" className="in" value={f.allocation} onChange={(e) => setF({ ...f, allocation: e.target.value as LandedMode })}><option value="value">Spread by value</option><option value="quantity">Spread by quantity</option></select></div>
        <div className="fld adv"><label htmlFor="po-n">Notes</label><textarea id="po-n" className="in" style={{ minHeight: 70, paddingTop: 10 }} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <div className="fld adv"><label htmlFor="po-f">Attachments (proforma, LC, BL)</label><input id="po-f" type="file" accept=".pdf,image/*" multiple onChange={(e) => void upload(e.target.files)} />{files.map((x) => <small key={x.url} className="muted">{x.filename}</small>)}</div>
      </div>
    </SideDrawer>
  );
}

function PayDialog({ open, onOpenChange, initial, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; initial: { supplier_id?: string; purchase_id?: string }; onDone: () => Promise<unknown> }) {
  const { data: sups } = useSuspenseQuery({ queryKey: ["inventory", "suppliers"], queryFn: () => api.suppliers.list() });
  const owing = sups.filter((s) => s.open_pos.length);
  const [sid, setSid] = useState(initial.supplier_id ?? owing[0]?.id ?? "");
  const s = sups.find((x) => x.id === sid);
  const [pid, setPid] = useState(initial.purchase_id ?? "");
  const due = pid ? s?.open_pos.find((p) => p.id === pid)?.outstanding ?? 0 : s?.open_pos.reduce((a, p) => a + p.outstanding, 0) ?? 0;
  const [amount, setAmount] = useState(String(due || ""));
  const [method, setMethod] = useState("Bank");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  async function save() {
    setBusy(true);
    try { await api.suppliers.pay({ supplier_id: sid, purchase_id: pid || undefined, amount: Number(amount), method, reference: ref }); toast.success(`Paid BDT ${formatLakh(Number(amount))} to ${s?.name}`); await onDone(); onOpenChange(false); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Pay supplier</DialogTitle><DialogDescription>The payment reduces what you owe on the bill.</DialogDescription></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="fld"><label htmlFor="pay-s">Supplier</label><select id="pay-s" className="in" value={sid} onChange={(e) => { setSid(e.target.value); setPid(""); }}>{sups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div className="fld"><label htmlFor="pay-p">PO / bill</label><select id="pay-p" className="in" value={pid} onChange={(e) => { setPid(e.target.value); setAmount(String(s?.open_pos.find((p) => p.id === e.target.value)?.outstanding ?? "")); }}><option value="">Oldest bills first</option>{s?.open_pos.map((p) => <option key={p.id} value={p.id}>{p.number} · owed {formatLakh(p.outstanding)}</option>)}</select><small className="muted">Owed: BDT {formatLakh(due)}</small></div>
          <div className="fld"><label htmlFor="pay-a">Amount</label><input id="pay-a" className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="fld"><label htmlFor="pay-m">Method</label><select id="pay-m" className="in" value={method} onChange={(e) => setMethod(e.target.value)}>{["Bank", "Cash", "Cheque", "bKash", "LC"].map((m) => <option key={m}>{m}</option>)}</select></div>
          <div className="fld"><label htmlFor="pay-r">Reference</label><input id="pay-r" className="in" value={ref} onChange={(e) => setRef(e.target.value)} /></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn pri" type="button" disabled={busy || !due} onClick={save}>Pay</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

