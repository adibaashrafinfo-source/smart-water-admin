import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ShoppingCart, TrendingUp, Clock, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import { useAuth } from "@/hooks/useAuth";
import { canAccessPath } from "@/lib/rules/roles";
import type { ReturnOutcome } from "@/api/mock/sales";
import { formatLakh } from "@/lib/rules/money";
import { shortLakh } from "@/lib/rules/stock";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "./ProductsPage";
import { err, dayMon, payPill, downloadInvoice } from "./shared";

export const salesOptions = { queryKey: ["inventory", "sales-book"], queryFn: () => api.salesBook.overview() };
type Overview = Awaited<ReturnType<typeof api.salesBook.overview>>;
const TABS = ["Invoices", "Sales orders", "Returns", "Delivery challans", "Unpaid"] as const;

export function SalesPage({ tab: initialTab }: { tab?: string | undefined }) {
  const { data } = useSuspenseQuery(salesOptions);
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["inventory"] });
  const navigate = useNavigate();
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS.find((t) => t.toLowerCase().replace(/ /g, "-") === initialTab) ?? "Invoices");
  const [convert, setConvert] = useState<Overview["ready"][number] | null>(null);
  const [issueOpen, setIssueOpen] = useState(false);
  const [projectId, setProjectId] = useState(data.projects[0]?.id ?? "");
  const [issueWh, setIssueWh] = useState(data.warehouses[0]?.id ?? "");
  const [retNo, setRetNo] = useState(data.invoices.find((i) => i.number.endsWith("0410"))?.number ?? data.invoices[0]?.number ?? "");
  const [outcome, setOutcome] = useState<ReturnOutcome>("Credit note");
  const [retOpen, setRetOpen] = useState(false);
  const k = data.kpi;
  const { roles, access } = useAuth();
  const canPos = canAccessPath(roles, "/admin/inventory/pos", access);

  async function toInvoice(order_id: string) {
    try { const r = await api.sales.orderToInvoice({ order_id }); toast.success(`${r.number} created`); await refresh(); navigate({ to: "/admin/inventory/invoices/$id", params: { id: r.id } }); } catch (e) { err(e); }
  }

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">08 · Sales and Returns</div>
          <h1>Every sale, from order to payment</h1>
          <p>POS bills, dealer orders and project supply in one list. Convert accepted CRM quotations, issue project materials, and handle returns cleanly.</p>
        </div>
        <div className="acts">
          {data.can.returns && <button className="btn" type="button" onClick={() => document.getElementById("sale-return")?.scrollIntoView({ behavior: "smooth", block: "center" })}>+ Sale return</button>}
          {data.can.convert && <button className="btn" type="button" onClick={() => { if (data.ready[0]) setConvert(data.ready[0]); else toast.info("No accepted quotations are waiting. Accept one in CRM first."); }}>+ Sales order</button>}
          {canPos && <Link className="btn pri" to="/admin/inventory/pos">New POS sale</Link>}
        </div>
      </div>

      <section className="g4">
        <div className="card kpi"><div className="l">Sales today<span className="ico t-red"><ShoppingCart className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {formatLakh(k.today)}</div><div className="d">{k.today_count} invoices</div></div>
        <div className="card kpi"><div className="l">Sales, 30 days<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(k.sales_30)}</div></div>
        <div className="card kpi"><div className="l">Customer dues<span className="ico t-warn"><Clock className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(k.dues)}</div><div className="d">{k.open_count} open invoices</div></div>
        <div className="card kpi"><div className="l">Returns, 30 days<span className="ico t-navy"><Undo2 className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(k.returns_30)}</div><div className="d">{k.return_rate}% of sales</div></div>
      </section>

      <div className="tabs" role="tablist">{TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>

      <section className="card">
        <div className="ch"><h3>{tab}</h3><span className="muted">Sample data</span></div>
        <div className="scroll">
          {(tab === "Invoices" || tab === "Unpaid") && (
            <table className="tbl tight" style={{ minWidth: 760 }}>
              <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Channel</th><th className="num">Total</th><th className="num">Due</th><th>Status</th><th>PDF</th></tr></thead>
              <tbody>
                {data.invoices.filter((i) => tab === "Invoices" || i.due > 0).map((i) => (
                  <tr key={i.id}>
                    <td><Link to="/admin/inventory/invoices/$id" params={{ id: i.id }}><b>{i.number}</b></Link></td><td>{i.customer}</td><td>{dayMon(i.date)}</td><td>{i.channel}</td>
                    <td className="num">{formatLakh(i.total)}</td><td className="num">{formatLakh(i.due)}</td><td>{payPill(i.status)}</td>
                    <td><button className="lnk" type="button" onClick={() => downloadInvoice(i.id)}>Download</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "Sales orders" && (
            <table className="tbl tight" style={{ minWidth: 700 }}>
              <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Warehouse</th><th className="num">Total</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.orders.map((o) => (
                  <tr key={o.id}><td><b>{o.number}</b></td><td>{o.customer}</td><td>{dayMon(o.date)}</td><td>{o.warehouse}</td><td className="num">{formatLakh(o.total)}</td>
                    <td><span className={`b ${o.status === "Open" ? "b-warn" : "b-ok"}`}>{o.status}</span></td>
                    <td>{o.status === "Open" && data.can.convert ? <button className="lnk" type="button" onClick={() => toInvoice(o.id)}>Create invoice</button> : o.invoice ?? ""}</td></tr>
                ))}
                {!data.orders.length && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 24 }}>No sales orders yet. Convert an accepted quotation below.</td></tr>}
              </tbody>
            </table>
          )}
          {tab === "Returns" && (
            <table className="tbl tight" style={{ minWidth: 700 }}>
              <thead><tr><th>Return</th><th>Invoice</th><th>Customer</th><th>Date</th><th className="num">Items</th><th>Outcome</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {data.returns.map((r) => <tr key={r.id}><td><b>{r.number}</b></td><td>{r.invoice}</td><td>{r.customer}</td><td>{dayMon(r.date)}</td><td className="num">{r.items}</td><td>{r.outcome}</td><td className="num">{formatLakh(r.amount)}</td></tr>)}
                {!data.returns.length && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 24 }}>No returns.</td></tr>}
              </tbody>
            </table>
          )}
          {tab === "Delivery challans" && (
            <table className="tbl tight" style={{ minWidth: 600 }}>
              <thead><tr><th>Challan</th><th>Invoice</th><th>Customer</th><th>Date</th><th className="num">Items</th></tr></thead>
              <tbody>
                {data.challans.map((c) => <tr key={c.id}><td><b>{c.number}</b></td><td><Link to="/admin/inventory/invoices/$id" params={{ id: c.invoice_id }}>{c.invoice}</Link></td><td>{c.customer}</td><td>{dayMon(c.date)}</td><td className="num">{c.items}</td></tr>)}
                {!data.challans.length && <tr><td colSpan={5} className="muted" style={{ textAlign: "center", padding: 24 }}>No delivery challans yet. Create one from an invoice.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="g3">
        <div className="card">
          <div className="ch"><h3>From CRM: ready to invoice</h3><span className="b b-teal">Linked</span></div>
          <ul className="rows">
            {data.ready.map((q) => (
              <li key={q.id}><div className="g"><b>{q.number} · {q.customer}</b><small>Accepted · BDT {shortLakh(q.total)}</small></div>{data.can.convert && <button className="lnk" type="button" onClick={() => setConvert(q)}>Convert</button>}</li>
            ))}
            {!data.ready.length && <li className="muted">No accepted quotations waiting.</li>}
          </ul>
        </div>
        <div className="card">
          <div className="ch"><h3>Issue materials to project</h3></div>
          <div className="stack" style={{ gap: 12 }}>
            <div className="fld"><label htmlFor="m1">CRM project</label><select className="in" id="m1" value={projectId} onChange={(e) => setProjectId(e.target.value)}>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.number} · {p.name}</option>)}</select></div>
            <div className="fld"><label htmlFor="m2">Issue from</label><select className="in" id="m2" value={issueWh} onChange={(e) => setIssueWh(e.target.value)}>{data.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
            <button className="btn nv" type="button" disabled={!data.can.issue || !projectId} onClick={() => setIssueOpen(true)}>Pick items and issue</button>
          </div>
        </div>
        <div className="card" id="sale-return">
          <div className="ch"><h3>Sale return</h3></div>
          <div className="stack" style={{ gap: 12 }}>
            <div className="fld"><label htmlFor="r1">Which invoice is the product being returned from?</label><select className="in" id="r1" value={retNo} onChange={(e) => setRetNo(e.target.value)}>{data.invoices.map((i) => <option key={i.id} value={i.number}>{i.number} · {i.customer} · BDT {formatLakh(i.total)}</option>)}</select></div>
            <div className="fld"><label htmlFor="r2">Outcome</label><select className="in" id="r2" value={outcome} onChange={(e) => setOutcome(e.target.value as ReturnOutcome)}>{(["Credit note", "Refund", "Replacement"] as const).map((o) => <option key={o} value={o}>{o === "Credit note" ? "Credit note (reduce what customer owes)" : o === "Refund" ? "Refund (give money back)" : "Replacement (send same item again)"}</option>)}</select></div>
            <button className="btn" type="button" disabled={!data.can.returns} onClick={() => { if (!data.invoices.some((i) => i.number === retNo.trim())) { toast.error("Choose an invoice first."); return; } setRetOpen(true); }}>Create return</button>
          </div>
        </div>
      </section>

      <Benefit title="One list for counter, dealer and project sales" items={[["Quotation to invoice", "Accepted CRM quotes become sales orders in one click."], ["Project material control", "Stock issued to a plant job is tracked against that project."], ["Clean returns", "Stock, credit and invoice all update together."], ["Dues in view", "Unpaid and partly paid invoices are easy to chase."]]} />

      {convert && <ConvertDialog q={convert} warehouses={data.warehouses} onClose={() => setConvert(null)} onDone={async () => { await refresh(); setTab("Sales orders"); }} />}
      {issueOpen && <IssueDialog project={data.projects.find((p) => p.id === projectId)!} warehouse={data.warehouses.find((w) => w.id === issueWh)!} onClose={() => setIssueOpen(false)} onDone={refresh} />}
      {retOpen && <ReturnDialog number={retNo.trim()} outcome={outcome} onClose={() => setRetOpen(false)} onDone={async () => { await refresh(); setTab("Returns"); }} />}
    </>
  );
}

function ConvertDialog({ q, warehouses, onClose, onDone }: { q: Overview["ready"][number]; warehouses: Overview["warehouses"]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [wh, setWh] = useState(warehouses[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { const r = await api.quotations.toSalesOrder({ quotation_id: q.id, warehouse_id: wh }); toast.success(`${q.number} is now sales order ${r.number}`); await onDone(); onClose(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Convert {q.number}</DialogTitle><DialogDescription>{q.customer} · BDT {formatLakh(q.total)}. The sales order reserves nothing yet; goods leave the warehouse when you create the invoice.</DialogDescription></DialogHeader>
        <div className="fld"><label htmlFor="cv-w">Supply from</label><select id="cv-w" className="in" value={wh} onChange={(e) => setWh(e.target.value)}>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={go}>Create sales order</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IssueDialog({ project, warehouse, onClose, onDone }: { project: Overview["projects"][number]; warehouse: Overview["warehouses"][number]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [q, setQ] = useState<Record<string, string>>(() => Object.fromEntries(project.materials.map((m) => [m.product_id, String(Math.max(0, m.planned - m.issued))])));
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { const r = await api.projects.issueMaterials({ project_id: project.id, warehouse_id: warehouse.id, lines: Object.entries(q).map(([product_id, v]) => ({ product_id, qty: Number(v) || 0 })) }); toast.success(`${r.items} items issued to ${project.number}`); await onDone(); onClose(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[620px]">
        <DialogHeader><DialogTitle>Issue to {project.number} · {project.name}</DialogTitle><DialogDescription>From {warehouse.name}. Stock leaves the warehouse and is recorded against the project.</DialogDescription></DialogHeader>
        <table className="tbl tight">
          <thead><tr><th>Item</th><th className="num">Planned</th><th className="num">Issued</th><th className="num">Issue now</th></tr></thead>
          <tbody>{project.materials.map((m) => (
            <tr key={m.product_id}><td><b>{m.name}</b><div className="muted">{m.sku}</div></td><td className="num">{m.planned}</td><td className="num">{m.issued}</td>
              <td className="num"><input className="in" style={{ width: 84, textAlign: "right" }} inputMode="numeric" aria-label={`Issue ${m.name}`} value={q[m.product_id] ?? ""} disabled={m.issued >= m.planned} onChange={(e) => setQ({ ...q, [m.product_id]: e.target.value })} /></td></tr>
          ))}</tbody>
        </table>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn nv" type="button" disabled={busy} onClick={go}>Issue items</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReturnDialog({ number, outcome, onClose, onDone }: { number: string; outcome: ReturnOutcome; onClose: () => void; onDone: () => Promise<unknown> }) {
  const { data: inv } = useSuspenseQuery({ queryKey: ["inventory", "invoice-lines", number], queryFn: () => api.salesBook.invoiceLines({ invoice_id: number }) });
  const [q, setQ] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const picked = Object.values(q).reduce((a, n) => a + n, 0);
  const set = (id: string, max: number, v: number) => setQ((x) => ({ ...x, [id]: Math.max(0, Math.min(max, Math.floor(v) || 0)) }));
  async function go() {
    setBusy(true);
    try {
      const d = await api.sales.createReturn({ invoice_id: inv.id, outcome, lines: Object.entries(q).map(([product_id, qty]) => ({ product_id, qty })) });
      toast.success(outcome === "Replacement" ? `${d.number}: replacement recorded` : `${d.number}: ${outcome.toLowerCase()} for BDT ${formatLakh(d.amount ?? 0)}`);
      await onDone(); onClose();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  const hint = outcome === "Credit note" ? "Goods go back to stock and the amount comes off what the customer owes." : outcome === "Refund" ? "Goods go back to stock and the money is paid back." : "Goods come back and the same items go out again. No money changes.";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="uh-dlg sm:max-w-[640px]">
        <DialogHeader><DialogTitle>Return from {inv.number}</DialogTitle><DialogDescription>{inv.customer} · <b>{outcome}</b>. {hint}</DialogDescription></DialogHeader>
        <p className="muted" style={{ margin: "0 0 8px" }}>Type how many of each product come back. You can return just one product.</p>
        <ul className="rt-list">
          {inv.lines.map((l) => (
            <li key={l.product_id} className={l.returnable ? "" : "off"}>
              <div className="rt-name"><b>{l.name}</b><small>{l.sku} · sold {l.qty} · can return {l.returnable}</small></div>
              <div className="rt-step" role="group" aria-label={`Return ${l.name}`}>
                <button type="button" aria-label="Less" disabled={!l.returnable || !(q[l.product_id] ?? 0)} onClick={() => set(l.product_id, l.returnable, (q[l.product_id] ?? 0) - 1)}>−</button>
                <input inputMode="numeric" aria-label={`Quantity ${l.name}`} disabled={!l.returnable} value={q[l.product_id] ?? 0} onChange={(e) => set(l.product_id, l.returnable, Number(e.target.value.replace(/\D/g, "")))} />
                <button type="button" aria-label="More" disabled={!l.returnable || (q[l.product_id] ?? 0) >= l.returnable} onClick={() => set(l.product_id, l.returnable, (q[l.product_id] ?? 0) + 1)}>+</button>
                <button type="button" className="rt-all" disabled={!l.returnable} onClick={() => set(l.product_id, l.returnable, l.returnable)}>All</button>
              </div>
            </li>
          ))}
        </ul>
        <DialogFooter className="uh-dlg-foot"><span className="muted" style={{ marginRight: "auto" }}>{picked ? `${picked} item${picked > 1 ? "s" : ""} selected` : "Nothing selected yet"}</span><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy || !picked} onClick={go}>{busy ? "Saving…" : "Create return"}</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
