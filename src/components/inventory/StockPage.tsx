import { useEffect, useMemo, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Box, TrendingUp, ArrowLeftRight, Clock } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { formatLakh } from "@/lib/rules/money";
import { shortLakh } from "@/lib/rules/stock";
import { SideDrawer } from "@/components/admin/overlays";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "./ProductsPage";
import { ReorderForecast } from "./ReorderForecast";

export const stockLevelsOptions = { queryKey: ["inventory", "stock", "levels"], queryFn: () => api.stock.levels() };
const ledgerOptions = { queryKey: ["inventory", "stock", "ledger"], queryFn: () => api.stock.ledger({ limit: 60 }) };
const transitOptions = { queryKey: ["inventory", "stock", "transit"], queryFn: () => api.stock.transfers({ status: "In transit" }) };
const lotsOptions = { queryKey: ["inventory", "stock", "lots"], queryFn: () => api.stock.lotsNearExpiry({ days: 90 }) };

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");
const TYPE: Record<string, [string, string]> = {
  sale: ["Sale", "b-red"], sale_return: ["Return", "b-teal"], purchase: ["Purchase", "b-ok"], opening: ["Opening", "b-gray"], transfer_out: ["Transfer out", "b-teal"],
  transfer_in: ["Transfer in", "b-teal"], adjustment: ["Adjustment", "b-warn"], damaged: ["Damaged", "b-warn"], project_issue: ["Project issue", "b-navy"],
};
const REASONS = ["Damaged", "Count correction", "Lost", "Found", "Other"];

function stockPill(s: string) {
  if (s === "Healthy") return <span className="b b-ok">Healthy</span>;
  if (s === "Low") return <span className="b b-warn">Low</span>;
  return <span className="b b-red">{s}</span>;
}
function when(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")} ${d.toLocaleString("en-GB", { month: "short" })} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function ago(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? "sent today" : days === 1 ? "yesterday" : `${days} days ago`;
}

export function StockPage() {
  const { data } = useSuspenseQuery(stockLevelsOptions);
  const { data: ledger } = useSuspenseQuery(ledgerOptions);
  const { data: transit } = useSuspenseQuery(transitOptions);
  const { data: lots } = useSuspenseQuery(lotsOptions);
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["inventory"] });
  const [tab, setTab] = useState("all");
  const [adjust, setAdjust] = useState(false);
  const [count, setCount] = useState(false);
  const { rows, can_see_cost: cost, can_move: canMove, warehouses } = data;
  const [dhk, ctg] = [warehouses[0]!, warehouses[1]!];

  const kpi = useMemo(() => {
    const byWh = (w: string) => rows.reduce((a, r) => a + (r.value_cost_by_wh?.[w] ?? 0), 0);
    const atCost = rows.reduce((a, r) => a + (r.value_cost ?? 0), 0);
    const atSale = rows.reduce((a, r) => a + r.value_sale, 0);
    return { atCost, dhk: byWh(dhk.id), ctg: byWh(ctg.id), atSale, profit: atSale - atCost, exp60: lots.filter((l) => l.days <= 60).length };
  }, [rows, lots, dhk.id, ctg.id]);

  const expiringIds = new Set(lots.map((l) => l.product_id));
  const list = rows.filter((r) => {
    if (tab === "low") return r.status !== "Healthy";
    if (tab === "exp") return expiringIds.has(r.id);
    if (tab === dhk.id || tab === ctg.id) return (r.stock[tab] ?? 0) !== 0 || r.total === 0;
    return true;
  }).sort((a, b) => (a.status === "Healthy" ? 1 : 0) - (b.status === "Healthy" ? 1 : 0) || a.name.localeCompare(b.name));
  const showWh = (w: string) => tab !== dhk.id && tab !== ctg.id ? true : tab === w;

  async function act(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); toast.success(ok); await refresh(); } catch (e) { err(e); }
  }

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">06 · Stock and Warehouses</div>
          <h1>Stock control</h1>
          <p>Live quantity for Dhaka and Chattogram. Move stock between cities, correct counts, and see every movement in the ledger.</p>
        </div>
        {canMove && (
          <div className="acts">
            <button className="btn" type="button" onClick={() => setCount(true)}>Stock count</button>
            <button className="btn" type="button" onClick={() => setAdjust(true)}>Adjust stock</button>
            <a className="btn pri" href="#transfer" onClick={() => document.getElementById("tr-product")?.focus()}>+ Transfer</a>
          </div>
        )}
      </div>

      <section className="g4">
        {cost && <div className="card kpi"><div className="l">Stock value at cost<span className="ico t-navy"><Box className="i" /></span></div><div className="v">BDT {shortLakh(kpi.atCost)}</div><div className="d">{dhk.name} {shortLakh(kpi.dhk)} · {ctg.name} {shortLakh(kpi.ctg)}</div></div>}
        <div className="card kpi"><div className="l">Stock value at sale price<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v">BDT {shortLakh(kpi.atSale)}</div><div className="d">{cost ? `Potential profit ${shortLakh(kpi.profit)}` : "Retail price list"}</div></div>
        <div className="card kpi"><div className="l">Transfers in transit<span className="ico t-teal"><ArrowLeftRight className="i" /></span></div><div className="v">{transit.length}</div><div className="d">{transit[0] ? `${transit[0].from} to ${transit[0].to}` : "Nothing on the way"}</div></div>
        <div className="card kpi"><div className="l">Lots expiring in 60 days<span className="ico t-warn"><Clock className="i" /></span></div><div className="v">{kpi.exp60}</div><div className="d">Chemicals and media</div></div>
      </section>

      <div className="tabs" role="tablist">
        {[["all", "All warehouses"], [dhk.id, dhk.name], [ctg.id, ctg.name], ["low", "Low stock"], ["exp", "Expiring"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab${tab === k ? " on" : ""}`} onClick={() => setTab(k!)}>{l}</button>
        ))}
      </div>

      <div className="split">
        <section className="card wide">
          <div className="ch"><h3>Stock by warehouse</h3><span className="muted">{list.length} products</span></div>
          <div className="scroll">
            <table className="tbl tight" style={{ minWidth: 680 }}>
              <thead><tr><th>Product</th>{showWh(dhk.id) && <th className="num">{dhk.name}</th>}{showWh(ctg.id) && <th className="num">{ctg.name}</th>}<th className="num">Total</th><th className="num">Reorder at</th>{cost && <th className="num">Value at cost</th>}<th>Status</th></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.name}</b><div className="muted">{r.sku}</div></td>
                    {showWh(dhk.id) && <td className="num">{r.stock[dhk.id] ?? 0}</td>}
                    {showWh(ctg.id) && <td className="num">{r.stock[ctg.id] ?? 0}</td>}
                    <td className="num"><b>{(r.stock[dhk.id] ?? 0) + (r.stock[ctg.id] ?? 0)}</b></td>
                    <td className="num">{r.reorder_level}</td>
                    {cost && <td className="num">{formatLakh(r.value_cost ?? 0)}</td>}
                    <td>{stockPill(r.status)}</td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 28 }}>Nothing in this tab.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <div className="stack narrow">
          {canMove && <ReorderForecast />}
          {canMove && <TransferForm rows={rows} warehouses={warehouses} onDone={refresh} />}
          <section className="card">
            <div className="ch"><h3>In transit</h3></div>
            <ul className="rows">
              {transit.map((t) => (
                <li key={t.id}>
                  <div className="g"><b>{t.number} · {t.sku} ×{t.qty}</b><small>{t.from} to {t.to} · {ago(t.sent_at)}</small>
                    {canMove && <div className="row" style={{ gap: 8, marginTop: 8 }}>
                      <button className="btn sm nv" type="button" onClick={() => act(() => api.stock.transferReceive({ id: t.id }), `${t.number} received in ${t.to}`)}>Receive</button>
                      <button className="btn sm" type="button" onClick={() => act(() => api.stock.transferCancel({ id: t.id }), `${t.number} cancelled`)}>Cancel</button>
                    </div>}
                  </div>
                  <span className="b b-teal">On the way</span>
                </li>
              ))}
              {!transit.length && <li className="muted">No transfers on the way.</li>}
            </ul>
          </section>
        </div>
      </div>

      <div className="split">
        <section className="card wide">
          <div className="ch"><h3>Stock ledger</h3><span className="muted">Every movement, with user and reference</span></div>
          <div className="scroll">
            <table className="tbl tight" style={{ minWidth: 700 }}>
              <thead><tr><th>When</th><th>Product</th><th>Type</th><th className="num">Qty</th><th>Warehouse</th><th>Reference</th><th>User</th></tr></thead>
              <tbody>
                {ledger.map((m) => {
                  const [label, tone] = TYPE[m.type] ?? [m.type, "b-gray"];
                  return (
                    <tr key={m.id}>
                      <td>{when(m.at)}</td><td>{m.product}</td><td><span className={`b ${tone}`}>{label}</span></td>
                      <td className="num">{m.qty > 0 ? `+ ${m.qty}` : `− ${Math.abs(m.qty)}`}</td><td>{m.warehouse}</td><td>{m.reference}</td><td className="muted">{m.user}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card narrow">
          <div className="ch"><h3>Lots near expiry</h3></div>
          <ul className="rows">
            {lots.map((l) => (
              <li key={l.id}>
                <div className="g"><b>{l.product} · Lot {l.lot_no}</b><small>{l.warehouse} · {l.qty} {l.unit.toLowerCase()}{l.qty === 1 ? "" : "s"} · expires {new Date(l.expiry_date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</small></div>
                <span className={`b ${l.days <= 0 ? "b-red" : l.days <= 60 ? "b-warn" : "b-gray"}`}>{l.days <= 0 ? "Expired" : `${l.days} days`}</span>
              </li>
            ))}
            {!lots.length && <li className="muted">No lots expire in the next 90 days.</li>}
          </ul>
        </section>
      </div>

      <Benefit title="Always know what is on which shelf" items={[["Two warehouses, one view", "Dhaka and Chattogram stock side by side."], ["Controlled transfers", "Sent, in transit and received, with a challan."], ["Less waste", "Expiry alerts for chemicals and media before they spoil."], ["Audit trail", "Every change is recorded, so loss is easy to trace."]]} />

      {adjust && <AdjustDialog open={adjust} onOpenChange={setAdjust} rows={rows} warehouses={warehouses} onDone={refresh} />}
      {count && <CountDrawer open={count} onOpenChange={setCount} warehouses={warehouses} onDone={refresh} />}
    </>
  );
}

type Rows = Awaited<ReturnType<typeof api.stock.levels>>["rows"];
type Whs = { id: string; name: string }[];

function TransferForm({ rows, warehouses, onDone }: { rows: Rows; warehouses: Whs; onDone: () => Promise<unknown> }) {
  const [from, setFrom] = useState(warehouses[0]!.id);
  const [to, setTo] = useState(warehouses[1]!.id);
  const [product, setProduct] = useState(rows.find((r) => r.sku === "RESIN-AN-25")?.id ?? rows[0]?.id ?? "");
  const [qty, setQty] = useState("10");
  const [busy, setBusy] = useState(false);
  const have = rows.find((r) => r.id === product)?.stock[from] ?? 0;
  async function send() {
    setBusy(true);
    try {
      const t = await api.stock.transferSend({ from_warehouse_id: from, to_warehouse_id: to, product_id: product, qty: Number(qty) });
      toast.success(`${t.number} sent. Challan created.`);
      await onDone();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <section className="card" id="transfer">
      <div className="ch"><h3>Transfer stock</h3></div>
      <div className="stack" style={{ gap: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div className="fld"><label htmlFor="tr-from">From</label><select id="tr-from" className="in" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value === to) setTo(warehouses.find((w) => w.id !== e.target.value)!.id); }}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
          <div className="fld"><label htmlFor="tr-to">To</label><select id="tr-to" className="in" value={to} onChange={(e) => { setTo(e.target.value); if (e.target.value === from) setFrom(warehouses.find((w) => w.id !== e.target.value)!.id); }}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
        </div>
        <div className="fld"><label htmlFor="tr-product">Product</label><select id="tr-product" className="in" value={product} onChange={(e) => setProduct(e.target.value)}>{rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
        <div className="fld"><label htmlFor="tr-qty">Quantity</label><input id="tr-qty" className="in" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} /><small className="muted">{have} available in {warehouses.find((w) => w.id === from)?.name}</small></div>
        <button className="btn nv" type="button" disabled={busy} onClick={send}>Send transfer</button>
      </div>
    </section>
  );
}

function AdjustDialog({ open, onOpenChange, rows, warehouses, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; rows: Rows; warehouses: Whs; onDone: () => Promise<unknown> }) {
  const [product, setProduct] = useState(rows[0]?.id ?? "");
  const [wh, setWh] = useState(warehouses[0]!.id);
  const [mode, setMode] = useState<"delta" | "set">("delta");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const have = rows.find((r) => r.id === product)?.stock[wh] ?? 0;
  async function save() {
    if (!reason) { toast.error("Choose a reason for the adjustment."); return; }
    setBusy(true);
    try {
      const r = await api.stock.adjust({ product_id: product, warehouse_id: wh, mode, qty: Number(qty), reason, note });
      toast.success(`Stock adjusted. New quantity ${r.after}.`);
      await onDone();
      onOpenChange(false);
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Adjust stock</DialogTitle><DialogDescription>Every adjustment is written to the ledger and the audit log.</DialogDescription></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="fld"><label htmlFor="ad-p">Product</label><select id="ad-p" className="in" value={product} onChange={(e) => setProduct(e.target.value)}>{rows.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.sku}</option>)}</select></div>
          <div className="fld"><label htmlFor="ad-w">Warehouse</label><select id="ad-w" className="in" value={wh} onChange={(e) => setWh(e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select><small className="muted">Current quantity: {have}</small></div>
          <div className="fld"><label htmlFor="ad-q">{mode === "delta" ? "Change (+ or −)" : "New quantity"}</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="ad-q" className="in" inputMode="numeric" placeholder={mode === "delta" ? "-1" : String(have)} value={qty} onChange={(e) => setQty(e.target.value)} />
              <select className="in" aria-label="Adjustment type" style={{ maxWidth: 150 }} value={mode} onChange={(e) => setMode(e.target.value as "delta" | "set")}><option value="delta">+/− qty</option><option value="set">New qty</option></select>
            </div>
          </div>
          <div className="fld"><label htmlFor="ad-r">Reason (required)</label><select id="ad-r" className="in" value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Choose a reason</option>{REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
          <div className="fld"><label htmlFor="ad-n">Note</label><input id="ad-n" className="in" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn pri" type="button" disabled={busy || !qty} onClick={save}>Save adjustment</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CountDrawer({ open, onOpenChange, warehouses, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; warehouses: Whs; onDone: () => Promise<unknown> }) {
  const [wh, setWh] = useState(warehouses[0]!.id);
  const [sheet, setSheet] = useState<{ product_id: string; name: string; sku: string; expected: number }[] | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function load(w: string) {
    setWh(w); setSheet(null); setCounts({});
    try { setSheet(await api.stock.countSheet({ warehouse_id: w })); } catch (e) { err(e); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(warehouses[0]!.id); }, []);
  const diffs = (sheet ?? []).filter((r) => counts[r.product_id] !== undefined && counts[r.product_id] !== "" && Number(counts[r.product_id]) !== r.expected).length;
  async function confirm() {
    setBusy(true);
    try {
      const r = await api.stock.confirmCount({ warehouse_id: wh, counts: (sheet ?? []).map((s) => ({ product_id: s.product_id, counted: counts[s.product_id] === undefined || counts[s.product_id] === "" ? null : Number(counts[s.product_id]) })) });
      toast.success(`${r.adjusted} differences saved as adjustments`);
      await onDone();
      onOpenChange(false);
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <SideDrawer open={open} onOpenChange={onOpenChange} title="Stock count sheet" description="Enter what you count. Differences become adjustments when you confirm."
      footer={<><button className="btn" type="button" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn pri" type="button" disabled={busy || !diffs} onClick={confirm}>Confirm {diffs} differences</button></>}>
      <div className="fld" style={{ marginBottom: 14 }}><label htmlFor="cs-w">Warehouse</label><select id="cs-w" className="in" value={wh} onChange={(e) => void load(e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
      <table className="tbl tight">
        <thead><tr><th>Product</th><th className="num">Expected</th><th className="num">Counted</th><th className="num">Diff</th></tr></thead>
        <tbody>
          {(sheet ?? []).map((r) => {
            const c = counts[r.product_id];
            const d = c === undefined || c === "" ? null : Number(c) - r.expected;
            return (
              <tr key={r.product_id}>
                <td><b>{r.name}</b><div className="muted">{r.sku}</div></td>
                <td className="num">{r.expected}</td>
                <td className="num"><input className="in" aria-label={`Counted ${r.name}`} style={{ width: 80, minHeight: 34, textAlign: "right" }} inputMode="numeric" value={c ?? ""} onChange={(e) => setCounts({ ...counts, [r.product_id]: e.target.value })} /></td>
                <td className="num">{d === null || Number.isNaN(d) ? "—" : <span className={`b ${d === 0 ? "b-ok" : "b-warn"}`}>{d > 0 ? `+${d}` : d}</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </SideDrawer>
  );
}
