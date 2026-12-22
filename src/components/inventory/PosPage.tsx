import { useEffect, useMemo, useRef, useState } from "react";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, Link } from "@tanstack/react-router";
import { Barcode, Disc3, Cylinder, FlaskConical, Package, Gauge, Droplets, Waves, ChevronUp, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { formatLakh, formatBDT } from "@/lib/rules/money";
import { posTotals } from "@/lib/rules/pos";
import { SideDrawer, ConfirmDialog } from "@/components/admin/overlays";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "./ProductsPage";
import { downloadInvoicePdf, printInvoicePdf, type PdfInvoice } from "./invoicePdf";

type Meta = Awaited<ReturnType<typeof api.pos.meta>>;
type Prod = Meta["products"][number] & { cost?: number };
type Line = { product_id: string; qty: number; price: number };
const METHODS = ["Cash", "bKash", "Nagad", "Card", "Bank"] as const;
type Method = (typeof METHODS)[number];
const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");

const ICONS: Record<string, [typeof Package, string]> = {
  "pc-1": [Disc3, "c1"], "pc-2": [Cylinder, "c2"], "pc-3": [Package, "c4"], "pc-4": [FlaskConical, "c5"], "pc-5": [Gauge, "c2"], "pc-6": [Droplets, "c3"], "pc-7": [Waves, "c1"],
};

export function PosPage() {
  const [wh, setWh] = useState<string | undefined>(undefined);
  const metaOptions = { queryKey: ["pos", "meta", wh ?? "mine"], queryFn: () => api.pos.meta(wh ? { warehouse_id: wh } : {}) };
  const { data: meta } = useSuspenseQuery(metaOptions);
  const held = useQuery({ queryKey: ["pos", "held"], queryFn: () => api.pos.heldList() });
  const client = useQueryClient();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [list, setList] = useState("retail");
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState("cus-walkin");
  const [discount, setDiscount] = useState(0);
  const [vatRate, setVatRate] = useState<number>(meta.vat_rate);
  const [mode, setMode] = useState<"full" | "due">("full");
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [pays, setPays] = useState<Record<Method, number>>({ Cash: 0, bKash: 0, Nagad: 0, Card: 0, Bank: 0 });
  const [refs, setRefs] = useState<Partial<Record<Method, string>>>({});
  const [active, setActive] = useState<Method>("Cash");
  const [heldId, setHeldId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [newCust, setNewCust] = useState(false);
  const [drawer, setDrawer] = useState<"held" | "today" | null>(null);
  const [sheet, setSheet] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const custRef = useRef<HTMLSelectElement>(null);

  const products = meta.products as Prod[];
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const cust = meta.customers.find((c) => c.id === customer) ?? meta.customers[0]!;
  const totals = posTotals(lines.map((l) => ({ qty: l.qty, price: l.price, cost: byId.get(l.product_id)?.cost })), discount, vatRate);
  const paid = METHODS.reduce((a, m) => a + (pays[m] || 0), 0);
  const balance = Math.max(0, Math.round((totals.total - paid) * 100) / 100);
  // "Full payment": the selected method always carries the rest of the bill.
  useEffect(() => {
    if (mode !== "full") return;
    const others = METHODS.reduce((a, m) => a + (m === active ? 0 : pays[m] || 0), 0);
    const want = Math.max(0, Math.round((totals.total - others) * 100) / 100);
    if ((pays[active] || 0) !== want) setPays((p) => ({ ...p, [active]: want }));
  }, [mode, active, totals.total, pays]);
  const qty = (id: string) => lines.find((l) => l.product_id === id)?.qty ?? 0;

  const shown = products.filter((p) => (cat === "all" || p.category_id === cat) && (!q.trim() || `${p.name} ${p.sku} ${p.barcode ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())));

  function add(p: Prod, n = 1) {
    const have = qty(p.id);
    if (have + n > p.stock) { toast.error(p.stock <= 0 ? `${p.name} is out of stock.` : `Only ${p.stock} ${p.name} in stock.`); return; }
    setLines((ls) => have ? ls.map((l) => (l.product_id === p.id ? { ...l, qty: l.qty + n } : l)) : [...ls, { product_id: p.id, qty: n, price: p.prices[list] ?? 0 }]);
  }
  function step(id: string, d: number) {
    const p = byId.get(id)!;
    setLines((ls) => ls.flatMap((l) => {
      if (l.product_id !== id) return [l];
      const next = l.qty + d;
      if (next > p.stock) { toast.error(`Only ${p.stock} in stock.`); return [l]; }
      return next <= 0 ? [] : [{ ...l, qty: next }];
    }));
  }
  function changeList(code: string) {
    setList(code);
    setLines((ls) => ls.map((l) => ({ ...l, price: byId.get(l.product_id)?.prices[code] ?? l.price })));
  }
  function clear() {
    setLines([]); setDiscount(0); setCustomer("cus-walkin"); setMode("full"); setVatRate(meta.vat_rate); setPays({ Cash: 0, bKash: 0, Nagad: 0, Card: 0, Bank: 0 }); setRefs({}); setHeldId(undefined); setActive("Cash");
  }
  function pickMethod(m: Method) {
    setActive(m);
    if (!pays[m] && balance > 0) setPays((p) => ({ ...p, [m]: balance }));
  }
  function onScan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const code = q.trim();
    const exact = products.find((p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase());
    if (exact) { add(exact); setQ(""); } else if (shown.length === 1) { add(shown[0]!); setQ(""); }
  }

  async function complete() {
    if (!lines.length) { toast.error("Add at least one product to the bill."); return; }
    setBusy(true);
    try {
      const r = await api.pos.checkout({
        customer_id: customer, warehouse_id: meta.warehouse_id, price_list: list, discount, held_id: heldId, ...(meta.can_set_vat && vatRate !== meta.vat_rate ? { vat_rate: vatRate } : {}), ...(balance > 0 ? { due_date: dueDate } : {}),
        lines: lines.map((l) => ({ product_id: l.product_id, qty: l.qty, ...(meta.can_override_price ? { price: l.price } : {}) })),
        payments: METHODS.filter((m) => pays[m] > 0).map((m) => ({ method: m, amount: pays[m], reference: refs[m] })),
      });
      toast.success(`${r.number} saved`);
      clear();
      await client.invalidateQueries({ queryKey: ["pos"] });
      await client.invalidateQueries({ queryKey: ["inventory"] });
      navigate({ to: "/admin/inventory/invoices/$id", params: { id: r.id } });
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  async function hold() {
    try {
      await api.pos.hold({ id: heldId, customer_id: customer, price_list: list, warehouse_id: meta.warehouse_id, lines, discount });
      toast.success("Bill held"); clear(); await held.refetch();
    } catch (e) { err(e); }
  }
  async function resume(id: string) {
    try {
      const h = await api.pos.resume({ id });
      setLines(h.lines); setCustomer(h.customer_id); setList(h.price_list); setDiscount(h.discount); setHeldId(h.id); setDrawer(null);
    } catch (e) { err(e); }
  }
  function draftPdf(): PdfInvoice {
    return {
      number: meta.next_number, created_at: new Date().toISOString(), warehouse: meta.warehouses.find((w) => w.id === meta.warehouse_id)?.name ?? "", status: "DRAFT",
      customer: { name: cust.name, phone: cust.phone }, subtotal: totals.subtotal, discount: totals.discount, taxable: totals.taxable, vat_rate: vatRate, vat: totals.vat, total: totals.total, paid, balance,
      lines: lines.map((l) => { const p = byId.get(l.product_id)!; return { name: p.name, sku: p.sku, qty: l.qty, price: l.price, amount: l.qty * l.price }; }),
      methods: METHODS.filter((m) => pays[m] > 0), payments: METHODS.filter((m) => pays[m] > 0).map((m) => ({ method: m, amount: pays[m], at: new Date().toISOString() })),
      company: { legal_name: "Smart Water & Technologies", tagline: "Water Treatment Solutions · Dhaka · Chattogram", phone: "[Company phone]", email: "[Company email]", website: "[Website]", bin: "[BIN number]", notes: "Proforma bill. The sale is not saved yet.", terms: "Prices valid today. Stock is not reserved." },
    };
  }
  const opts = { size: "a4" as const, showVat: true, showLogo: true, showTerms: true, skuOnly: false };

  // keyboard: F2 search, F4 customer, F8 complete, Esc clear
  const keyState = useRef({ complete, lines });
  keyState.current = { complete, lines };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "F2") { e.preventDefault(); searchRef.current?.focus(); }
      else if (e.key === "F4") { e.preventDefault(); custRef.current?.focus(); }
      else if (e.key === "F8") { e.preventDefault(); void keyState.current.complete(); }
      else if (e.key === "Escape" && keyState.current.lines.length && !document.querySelector("[role=dialog]")) { setConfirmClear(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">02 · POS Dashboard</div>
          <h1>Point of Sale</h1>
          <p>Search or scan a product, add it to the bill, take payment and download the invoice. Stock drops the moment the sale is completed.</p>
        </div>
        <div className="acts">
          {meta.can_pick_warehouse && (
            <select className="in" aria-label="Warehouse" value={meta.warehouse_id} onChange={(e) => { setWh(e.target.value); setLines([]); }}>
              {meta.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          )}
          <button className="btn" type="button" onClick={() => setDrawer("held")}>Held bills ({held.data?.length ?? 0})</button>
          <button className="btn" type="button" onClick={() => setDrawer("today")}>Today's bills</button>
        </div>
      </div>

      <div className="pos">
        <div className="pos-l">
          <div className="pos-bar">
            <label className="search in" style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Barcode className="i" style={{ width: 18, height: 18, color: "var(--mut)" }} />
              <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onScan} placeholder="Scan barcode or search name, SKU, brand... (F2)" aria-label="Scan or search products" style={{ border: 0, outline: 0, flex: 1, background: "transparent", font: "inherit" }} />
            </label>
            <select className="in" aria-label="Price list" value={list} onChange={(e) => changeList(e.target.value)} style={{ maxWidth: 200 }}>
              {meta.price_lists.map((p) => <option key={p.code} value={p.code}>{p.name} price list</option>)}
            </select>
          </div>
          <div className="tabs" role="tablist" style={{ flexWrap: "wrap" }}>
            {[{ id: "all", name: "All" }, ...meta.categories].map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={`tab${cat === c.id ? " on" : ""}`} onClick={() => setCat(c.id)}>{c.name}</button>
            ))}
          </div>
          <div className="ptiles">
            {shown.map((p) => {
              const inBill = qty(p.id);
              const [Icon, tone] = ICONS[p.category_id] ?? [Package, "c2"];
              const out = p.stock <= 0;
              const low = !out && p.stock <= p.reorder_level;
              return (
                <button key={p.id} type="button" className={`ptile${inBill ? " sel" : ""}`} onClick={() => add(p)} disabled={out} style={out ? { opacity: 0.55, cursor: "not-allowed" } : undefined} aria-label={`Add ${p.name}`}>
                  <div className={`img ${out ? "c3" : tone}`}><Icon /><span className="q" style={low || out ? { color: "var(--red-d)" } : undefined}>{p.stock}</span></div>
                  <b>{p.name}</b>
                  <small>{p.sku}{inBill ? ` · in bill ×${inBill}` : out ? " · out of stock" : low ? " · low stock" : ""}</small>
                  <div className="pr"><strong>{formatLakh(p.prices[list] ?? 0)}</strong><em>per {p.unit === "Piece" ? "pc" : p.unit.toLowerCase()}</em></div>
                </button>
              );
            })}
            {!shown.length && <p className="muted">No product matches “{q}”.</p>}
          </div>
        </div>

        <aside className={`pos-r${sheet ? " open" : ""}`} aria-label="Current bill">
          <button type="button" className="sheet-t" onClick={() => setSheet((s) => !s)} aria-expanded={sheet}>
            <span>Current bill · {lines.length} item{lines.length === 1 ? "" : "s"}</span><b>{formatBDT(totals.total)}</b>{sheet ? <ChevronDown className="i" /> : <ChevronUp className="i" />}
          </button>
          <div className="cart-h">
            <h3>Current bill <span className="b b-teal">{meta.next_number}</span></h3>
            <div className="row" style={{ gap: 8 }}>
              <select ref={custRef} className="in" aria-label="Customer (F4)" value={customer} onChange={(e) => setCustomer(e.target.value)} style={{ flex: 1 }}>
                {meta.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button className="btn" type="button" onClick={() => setNewCust(true)}>+ New</button>
            </div>
            {!cust.is_walk_in && <small className="muted">Credit limit {formatLakh(cust.credit_limit)} · due now {formatLakh(cust.due)}</small>}
          </div>
          {lines.map((l) => {
            const p = byId.get(l.product_id)!;
            return (
              <div className="cl" key={l.product_id}>
                <div>
                  <b>{p.name}</b>
                  {meta.can_override_price ? (
                    <small>BDT <input type="number" min={0} aria-label={`Price for ${p.name}`} value={l.price} onChange={(e) => setLines((ls) => ls.map((x) => x.product_id === l.product_id ? { ...x, price: Number(e.target.value) || 0 } : x))} style={{ width: 80, border: "1px solid var(--line)", borderRadius: 6, padding: "1px 4px" }} /> each</small>
                  ) : <small>BDT {formatLakh(l.price)} each</small>}
                </div>
                <div className="qty"><button type="button" aria-label={`Less ${p.name}`} onClick={() => step(l.product_id, -1)}>−</button><span>{l.qty}</span><button type="button" aria-label={`More ${p.name}`} onClick={() => step(l.product_id, 1)}>+</button></div>
                <span className="amt">{formatLakh(l.qty * l.price)}</span>
              </div>
            );
          })}
          {!lines.length && <p className="muted" style={{ padding: "20px", textAlign: "center" }}>Tap a product or scan a barcode to start the bill.</p>}
          <div className="tot">
            <div><span>Subtotal</span><b>{formatLakh(totals.subtotal)}</b></div>
            <div><span>Discount</span><span>– <input type="number" min={0} aria-label="Discount amount" value={discount || ""} placeholder="0" onChange={(e) => setDiscount(Math.max(0, Number(e.target.value) || 0))} style={{ width: 90, textAlign: "right", border: "1px solid var(--line)", borderRadius: 6, padding: "2px 6px", fontWeight: 600 }} /></span></div>
            <div><span>VAT {meta.can_set_vat ? <><input type="number" min={0} max={100} step="0.5" aria-label="VAT percent" value={vatRate} onChange={(e) => setVatRate(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} style={{ width: 64, textAlign: "right", border: "1px solid var(--line)", borderRadius: 6, padding: "2px 6px" }} /> %</> : `${vatRate}%`}</span><b>{formatLakh(totals.vat)}</b></div>
            {meta.show_profit && <div className="pf"><span>Profit on this bill (admin only)</span><span>{formatLakh(totals.profit)} · {totals.profit_pct}%</span></div>}
            <div className="grand"><span>Total</span><span>{formatBDT(totals.total)}</span></div>
          </div>
          <div className="pay-mode" role="tablist" aria-label="Payment type">
            <button type="button" role="tab" aria-selected={mode === "full"} className={mode === "full" ? "on" : ""} onClick={() => setMode("full")}>Full payment</button>
            <button type="button" role="tab" aria-selected={mode === "due"} className={mode === "due" ? "on" : ""} onClick={() => { if (cust.is_walk_in) { toast.error("Choose a customer first. Walk-in customers must pay in full."); return; } setMode("due"); }}>Due / part payment</button>
          </div>
          <div className="pays" role="tablist" aria-label="Payment method">
            {METHODS.filter((m) => meta.pay_methods.includes(m)).map((m) => <button key={m} type="button" role="tab" aria-selected={active === m} className={`pay${active === m ? " on" : ""}`} onClick={() => pickMethod(m)}>{m === "Bank" ? "Bank transfer" : m}</button>)}
          </div>
          <div className="pay-rows">
            <div><label htmlFor="pay-amt">{active} received</label><input id="pay-amt" type="number" min={0} value={pays[active] || ""} placeholder="0" onChange={(e) => setPays((p) => ({ ...p, [active]: Math.max(0, Number(e.target.value) || 0) }))} style={{ width: 120, textAlign: "right", border: "1px solid var(--line)", borderRadius: 8, padding: "4px 8px", fontWeight: 600 }} /></div>
            {active !== "Cash" && <div><label htmlFor="pay-ref">Reference</label><input id="pay-ref" value={refs[active] ?? ""} placeholder="Transaction ID" onChange={(e) => setRefs((r) => ({ ...r, [active]: e.target.value }))} style={{ width: 160, border: "1px solid var(--line)", borderRadius: 8, padding: "4px 8px" }} /></div>}
            {METHODS.filter((m) => m !== active && pays[m] > 0).map((m) => <div key={m}><span>{m} received</span><b>{formatLakh(pays[m])}</b></div>)}
            <div className="muted"><span>Balance due</span><b style={{ color: balance ? "var(--red-d)" : "var(--ink)" }}>{formatLakh(balance)}</b></div>
            {balance > 0 && <div><label htmlFor="due-date">Next payment date</label><input id="due-date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} style={{ border: "1px solid var(--line)", borderRadius: 8, padding: "4px 8px" }} /><small className="muted" style={{ display: "block" }}>{cust.name} will owe this. Admin is reminded 3 days before.</small></div>}
          </div>
          <div className="pos-act">
            <button className="btn pri xl" type="button" disabled={busy || !lines.length} onClick={complete}>{busy ? "Saving…" : `Complete sale · ${formatBDT(totals.total)}`}</button>
            <div className="hold" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)" }}>
              <button className="btn sm" type="button" disabled={!lines.length} onClick={() => downloadInvoicePdf(draftPdf(), opts)}>Download PDF</button>
              <button className="btn sm" type="button" disabled={!lines.length} onClick={() => printInvoicePdf(draftPdf(), opts)}>Print</button>
              <button className="btn sm" type="button" disabled={!lines.length} onClick={hold}>Hold bill</button>
            </div>
            <small className="muted" style={{ textAlign: "center" }}>F2 search · F4 customer · F8 complete · Esc clear</small>
          </div>
        </aside>
      </div>

      <Benefit title="Sell in under a minute, with the right price every time" items={[
        ["Fast counter billing", "Scan or tap products. No handwritten bills or calculator."],
        ["Live stock check", "Quantity on every tile, low stock flagged before you sell."],
        ["Split payments", "Cash, bKash, Nagad, card and bank on one bill."],
        ["Profit visible to admin", "Margin shows on each bill; cashiers do not see cost."],
      ]} />

      <ConfirmDialog open={confirmClear} onOpenChange={setConfirmClear} title="Clear this bill?" description="All items, discount and payments on the current bill will be removed." confirmLabel="Clear bill" danger onConfirm={() => { clear(); setConfirmClear(false); }} />
      <NewCustomer open={newCust} onOpenChange={setNewCust} onDone={async (id) => { await client.invalidateQueries({ queryKey: ["pos", "meta"] }); setCustomer(id); }} />
      <SideDrawer open={drawer === "held"} onOpenChange={(o) => setDrawer(o ? "held" : null)} title="Held bills" description="Bills parked at this counter.">
        <ul className="rows">
          {(held.data ?? []).map((h) => (
            <li key={h.id}>
              <div className="g"><b>{h.label}</b><small>{h.by_name} · {formatBDT(h.total)}</small></div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm nv" type="button" onClick={() => resume(h.id)}>Resume</button>
                <button className="btn sm" type="button" onClick={async () => { await api.pos.discard({ id: h.id }); await held.refetch(); toast.success("Held bill discarded"); }}>Discard</button>
              </div>
            </li>
          ))}
          {!held.data?.length && <li className="muted">No held bills.</li>}
        </ul>
      </SideDrawer>
      {drawer === "today" && <TodayBills onClose={() => setDrawer(null)} />}
    </>
  );
}

function TodayBills({ onClose }: { onClose: () => void }) {
  const { data } = useQuery({ queryKey: ["pos", "today"], queryFn: () => api.pos.todayBills() });
  return (
    <SideDrawer open onOpenChange={(o) => !o && onClose()} title="Today's bills" description="Invoices completed today.">
      <ul className="rows">
        {(data ?? []).map((b) => (
          <li key={b.id}>
            <div className="g"><Link to="/admin/inventory/invoices/$id" params={{ id: b.id }}><b>{b.number}</b></Link><small>{b.customer} · {new Date(b.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</small></div>
            <div style={{ textAlign: "right" }}><b>{formatLakh(b.total)}</b><div><span className={`b ${b.status === "PAID" ? "b-ok" : b.status === "PARTIAL" ? "b-warn" : "b-red"}`}>{b.status}</span></div></div>
          </li>
        ))}
        {data && !data.length && <li className="muted">No bills yet today.</li>}
      </ul>
    </SideDrawer>
  );
}

function NewCustomer({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: (id: string) => void }) {
  const [f, setF] = useState({ name: "", phone: "", address: "" });
  async function save() {
    try {
      const c = await api.pos.quickCustomer(f);
      if (c.duplicate) toast.warning(`${c.name} already uses this mobile number. That customer is selected.`); else toast.success(`${c.name} added`);
      onDone(c.id); onOpenChange(false); setF({ name: "", phone: "", address: "" });
    } catch (e) { err(e); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>New customer</DialogTitle></DialogHeader>
        <div className="stack" style={{ gap: 10 }}>
          <label className="fld"><span>Name</span><input className="in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></label>
          <label className="fld"><span>Phone</span><input className="in" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label className="fld"><span>Address</span><input className="in" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></label>
          <small className="muted">New customers start with no credit. They pay in full until accounts sets a credit limit.</small>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn pri" type="button" onClick={save}>Add customer</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
