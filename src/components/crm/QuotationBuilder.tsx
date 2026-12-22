import { useMemo, useState } from "react";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Steps, MoreToggle } from "@/components/common/Easy";
import { toast } from "sonner";
import { api } from "@/api";
import type { QuoteLine, BrandOption } from "@/api/mock/crm-ops";
import { quotationTotals, needsDiscountApproval, mergeTemplate } from "@/lib/rules/quotes";
import { LOST_REASONS } from "@/lib/rules/crm";
import { formatLakh, formatDate } from "@/lib/rules/money";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { Benefit } from "@/components/inventory/ProductsPage";
import { waHref, when } from "./common";
import { quoteTone } from "./QuotationsList";

const uidL = () => `ql-${Math.random().toString(36).slice(2, 9)}`;

export function QuotationBuilder({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: q } = useSuspenseQuery({ queryKey: ["crm", "quotation", id], queryFn: () => api.quotations.get({ id }) });
  const [f, setF] = useState(() => ({ customer_id: q.customer_id, contact: q.contact ?? "", valid_until: q.valid_until.slice(0, 10), lines: q.lines, discount_pct: q.discount_pct, terms: q.terms }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [dlg, setDlg] = useState<"" | "catalog" | "send" | "lost" | "order" | "project">("");
  const [optFor, setOptFor] = useState<string | null>(q.lines.find((l) => l.options?.length)?.id ?? null);
  const edit = q.can.edit;
  const t = useMemo(() => quotationTotals(f.lines, f.discount_pct, q.vat_rate), [f.lines, f.discount_pct, q.vat_rate]);
  const upd = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); setDirty(true); };
  const setLine = (lid: string, patch: Partial<QuoteLine>) => upd({ lines: f.lines.map((l) => (l.id === lid ? { ...l, ...patch } : l)) });
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["crm"] })]);

  async function run<T>(fn: () => Promise<T>, ok?: string) {
    setBusy(true);
    try { const r = await fn(); if (ok) toast.success(ok); await refresh(); return r; } catch (e) { err(e); return undefined; } finally { setBusy(false); }
  }
  const save = () => run(async () => { await api.quotations.save({ id, patch: { ...f, valid_until: f.valid_until } }); setDirty(false); }, "Quotation saved");
  async function send() {
    if (edit && dirty) { const ok = await save(); if (ok === undefined && dirty) return; }
    const r = await run(() => api.quotations.send({ id }));
    if (!r) return;
    if (r.status === "awaiting_approval") toast.warning(`Discount above ${q.limit_pct}% — sent to the Sales Manager for approval.`);
    else setDlg("send");
  }
  async function version() { const r = await run(() => api.quotations.newVersion({ id }), "New version created"); if (r) await navigate({ to: "/admin/crm/quotations/$id", params: { id: r.id } }); }
  async function pdf() { const { quotePdf } = await import("./quotePdf"); quotePdf({ ...q, contact: f.contact, lines: f.lines, terms: f.terms, totals: t }); }
  const link = typeof window !== "undefined" ? `${window.location.origin}/q/${q.token}` : `/q/${q.token}`;
  const msg = mergeTemplate(q.message, { customer: q.customer, quotation_no: `${q.number} v${q.version}`, link, total: `BDT ${formatLakh(q.totals.total)}` });
  const optLine = f.lines.find((l) => l.id === optFor);
  const optIdx = f.lines.findIndex((l) => l.id === optFor);
  const steps = [
    { l: "Created", at: q.created_at, done: true },
    { l: "Sent to customer", at: q.sent_at, done: !!q.sent_at },
    { l: "Opened by customer", at: q.opened_at, done: !!q.opened_at },
    { l: q.status === "Rejected" ? "Rejected" : "Accepted", at: q.accepted_at, done: q.status === "Approved", bad: q.status === "Rejected" },
  ];

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">06 · Quotation Management</div>
          <h1>{q.number} <span className={`b ${quoteTone(q.status)}`} style={{ verticalAlign: "middle" }}>Version {q.version} · {q.status}</span></h1>
          <p>Choose the customer, add items with price and quantity, check the total, then send it.{q.versions.length > 1 && <> Versions: {q.versions.map((v, i) => <span key={v.id}>{i ? ", " : " "}{v.id === q.id ? <b>v{v.version}</b> : <Link className="lnk" to="/admin/crm/quotations/$id" params={{ id: v.id }}>v{v.version}</Link>}</span>)}</>}</p>
        </div>
        <div className="acts">
          {q.can.version && <button className="btn" type="button" disabled={busy} onClick={version}>Duplicate as v{Math.max(...q.versions.map((v) => v.version)) + 1}</button>}
          <button className="btn" type="button" onClick={pdf}>Download PDF</button>
          {edit && <button className="btn" type="button" disabled={busy || !dirty} onClick={save}>Save</button>}
          {q.can.send && q.status !== "Sent" && <button className="btn pri" type="button" disabled={busy} onClick={send}>Send to customer</button>}
          {q.status === "Sent" && <button className="btn pri" type="button" onClick={() => setDlg("send")}>Send again</button>}
        </div>
      </div>

      {edit && <Steps items={["Choose the customer", "Add items, quantity and price", "Check the total and discount", "Save and send to the customer"]} />}
      <MoreToggle more={more} onToggle={() => setMore((m) => !m)} simple="Simple view: customer, items, total. Contact, brand options, terms and PDF preview are under more options." />
      {q.status === "Awaiting approval" && (
        <div className="card" style={{ background: "var(--warn-l)", borderColor: "var(--warn-l)", color: "var(--warn)", fontWeight: 500, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span>{q.discount_pct}% discount is above the {q.limit_pct}% limit and needs Sales Manager approval before sending.</span>
          {q.can.approve && <div className="row"><button className="btn" type="button" disabled={busy} onClick={() => run(() => api.quotations.approveDiscount({ id, approve: false }), "Discount declined")}>Decline</button><button className="btn pri" type="button" disabled={busy} onClick={() => run(() => api.quotations.approveDiscount({ id }), "Discount approved — the owner can send it now")}>Approve discount</button></div>}
        </div>
      )}
      {q.status === "Approved" && (
        <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span><b>Accepted by the customer.</b> {q.project_number && <>Project <Link className="lnk" to="/admin/crm/projects">{q.project_number}</Link>. </>}{q.order_number && <>Sales order {q.order_number}.</>}</span>
          <div className="row">{q.can.convert && <button className="btn pri" type="button" onClick={() => setDlg("project")}>Convert to project</button>}{q.can.order && <button className="btn" type="button" onClick={() => setDlg("order")}>Create sales order</button>}</div>
        </div>
      )}

      <section className={`split ${more ? "show-adv" : "hide-adv"}`}>
        <div className="stack wide">
          <div className="card">
            <h3 className="sec">Customer</h3>
            <div className="frm">
              <div className="fld"><label htmlFor="q1">Customer</label>{edit ? <select id="q1" className="in" value={f.customer_id} onChange={(e) => upd({ customer_id: e.target.value })}>{q.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select> : <input id="q1" className="in" readOnly value={q.customer} />}</div>
              <div className="fld adv"><label htmlFor="q2">Contact</label><input id="q2" className="in" readOnly={!edit} value={f.contact} onChange={(e) => upd({ contact: e.target.value })} /></div>
              <div className="fld adv"><label htmlFor="q3">Linked survey</label><input id="q3" className="in" readOnly value={q.survey_label ?? "No survey linked"} /></div>
              <div className="fld"><label htmlFor="q4">Valid until</label><input id="q4" type="date" className="in" readOnly={!edit} value={f.valid_until} onChange={(e) => upd({ valid_until: e.target.value })} /></div>
            </div>
          </div>

          <div className="card">
            <div className="ch"><h3>Items</h3>{edit && <div className="row"><button className="btn" type="button" onClick={() => setDlg("catalog")}>+ Add from catalog</button><button className="btn" type="button" onClick={() => upd({ lines: [...f.lines, { id: uidL(), name: "", brand: "Standard", qty: 1, price: 0 }] })}>+ Free-text line</button></div>}</div>
            <div className="scroll">
              <table className="tbl" style={{ minWidth: 640 }}>
                <thead><tr><th>#</th><th>Item</th><th className="adv">Brand</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Total (BDT)</th>{edit && <th />}</tr></thead>
                <tbody>
                  {f.lines.map((l, i) => (
                    <tr key={l.id}>
                      <td>{i + 1}</td>
                      <td>{edit ? <><input className="in" aria-label={`Item ${i + 1} name`} value={l.name} onChange={(e) => setLine(l.id, { name: e.target.value })} /><input className="in" aria-label={`Item ${i + 1} description`} style={{ marginTop: 4, fontSize: 12 }} placeholder="Description" value={l.description ?? ""} onChange={(e) => setLine(l.id, { description: e.target.value })} /></> : <><b>{l.name}</b>{l.description && <><br /><small className="muted">{l.description}</small></>}</>}</td>
                      <td className="adv">{edit ? <input className="in" list="uh-brands" aria-label={`Item ${i + 1} brand`} value={l.brand} onChange={(e) => setLine(l.id, { brand: e.target.value })} style={{ width: 120 }} /> : l.options?.length ? <span className="b b-navy">{l.brand}</span> : l.brand}
                        <div><button type="button" className="lnk" style={{ fontSize: 12 }} onClick={() => setOptFor(l.id)}>{l.options?.length ? `${l.options.length} options` : edit ? "+ Options" : ""}</button></div></td>
                      <td className="num">{edit ? <input className="in num" type="number" min={1} aria-label={`Item ${i + 1} quantity`} value={l.qty} onChange={(e) => setLine(l.id, { qty: Number(e.target.value) })} style={{ width: 70 }} /> : l.qty}</td>
                      <td className="num">{edit ? <input className="in num" type="number" min={0} aria-label={`Item ${i + 1} unit price`} value={l.price} onChange={(e) => setLine(l.id, { price: Number(e.target.value) })} style={{ width: 110 }} /> : formatLakh(l.price)}</td>
                      <td className="num">{formatLakh(l.qty * l.price)}</td>
                      {edit && <td><button type="button" className="lnk" aria-label={`Remove item ${i + 1}`} onClick={() => { upd({ lines: f.lines.filter((x) => x.id !== l.id) }); }}>Remove</button></td>}
                    </tr>
                  ))}
                  {!f.lines.length && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 20 }}>No items yet. Add from the catalog or type a free-text line.</td></tr>}
                </tbody>
              </table>
              <datalist id="uh-brands">{q.brands.map((b) => <option key={b} value={b} />)}</datalist>
              {edit && <div className="add-more"><button className="btn pri" type="button" onClick={() => setDlg("catalog")}>+ Add another product</button><button className="btn" type="button" onClick={() => upd({ lines: [...f.lines, { id: uidL(), name: "", brand: "Standard", qty: 1, price: 0 }] })}>+ Add extra item (type name and price)</button><small className="muted">Need more? Add as many products as you want. Totals update on their own.</small></div>}
            </div>
          </div>

          {optLine && <BrandOptions line={optLine} index={optIdx} edit={edit} onChange={(options, pick) => setLine(optLine.id, { options, ...(pick ? { brand: pick.brand, selected_option: pick.id, price: Math.round(pick.price / Math.max(1, optLine.qty)) } : {}) })} />}

          <div className="card adv">
            <div className="ch"><h3>Terms</h3>{edit && <select className="btn" aria-label="Terms template" value="" onChange={(e) => { const tt = q.terms_templates.find((x) => x.name === e.target.value); if (tt) upd({ terms: { delivery: tt.delivery, payment: tt.payment, warranty: tt.warranty } }); }}><option value="">Use template…</option>{q.terms_templates.map((x) => <option key={x.name}>{x.name}</option>)}</select>}</div>
            <div className="frm">
              <div className="fld"><label htmlFor="t1">Delivery time</label><input id="t1" className="in" readOnly={!edit} value={f.terms.delivery} onChange={(e) => upd({ terms: { ...f.terms, delivery: e.target.value } })} /></div>
              <div className="fld"><label htmlFor="t2">Payment</label><textarea id="t2" className="in" readOnly={!edit} value={f.terms.payment} onChange={(e) => upd({ terms: { ...f.terms, payment: e.target.value } })} /></div>
              <div className="fld"><label htmlFor="t3">Warranty</label><textarea id="t3" className="in" readOnly={!edit} value={f.terms.warranty} onChange={(e) => upd({ terms: { ...f.terms, warranty: e.target.value } })} /></div>
            </div>
          </div>
        </div>

        <div className="stack narrow">
          <div className="card">
            <div className="ch"><h3>Summary</h3></div>
            <ul className="rows">
              <li><div className="g">Subtotal</div><b className="num">{formatLakh(t.subtotal)}</b></li>
              <li><div className="g">{edit ? <label className="row" style={{ gap: 6 }}>Discount <input className="in num" type="number" min={0} max={50} step={0.5} aria-label="Discount percent" value={f.discount_pct} onChange={(e) => upd({ discount_pct: Number(e.target.value) })} style={{ width: 70 }} />%</label> : `Discount (${t.discount_pct}%)`}</div><b className="num">− {formatLakh(t.discount)}</b></li>
              <li><div className="g">VAT ({t.vat_rate}%)</div><b className="num">{formatLakh(t.vat)}</b></li>
              <li><div className="g"><b style={{ fontSize: 16 }}>Total (BDT)</b></div><b className="num" style={{ fontSize: 20, color: "var(--navy)" }}>{formatLakh(t.total)}</b></li>
            </ul>
            <div className="card" style={{ boxShadow: "none", background: "var(--warn-l)", borderColor: "var(--warn-l)", padding: "12px 14px", marginTop: 14, color: "var(--warn)", fontWeight: 500 }}>{needsDiscountApproval(f.discount_pct, q.limit_pct) ? (q.discount_ok ? "Discount approved by the Sales Manager." : `This discount needs Sales Manager approval before sending.`) : `Discounts above ${q.limit_pct}% need Sales Manager approval.`}</div>
          </div>
          <div className="card">
            <div className="ch"><h3>Status tracking</h3></div>
            <ul className="rows">{steps.map((s) => <li key={s.l}><div className="g"><b>{s.l}</b><small>{s.at ? when(s.at) : "Waiting"}</small></div><span className={`b ${s.bad ? "b-red" : s.done ? "b-ok" : "b-warn"}`}>{s.bad ? "Lost" : s.done ? "Done" : "Pending"}</span></li>)}</ul>
            {q.can.decide && <div className="row" style={{ marginTop: 12 }}><button className="btn" type="button" disabled={busy} onClick={() => setDlg("lost")}>Mark lost</button><button className="btn pri" type="button" disabled={busy} onClick={() => run(() => api.quotations.decide({ id, outcome: "Approved" }), "Marked as accepted")}>Mark accepted</button></div>}
          </div>
          <div className="card adv">
            <div className="ch"><h3>PDF preview</h3></div>
            <div style={{ border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden" }}>
              <div style={{ background: "linear-gradient(120deg,#4FA83F,#2F7D32)", color: "#fff", padding: "14px 16px", font: "600 17px Oswald,sans-serif" }}>Smart Water & Technologies · Quotation</div>
              <div style={{ padding: "14px 16px", fontSize: 12.5, display: "flex", flexDirection: "column", gap: 6 }}>
                <div><b>To:</b> {q.customer}</div><div><b>Ref:</b> {q.number} · v{q.version}</div><div><b>Total:</b> BDT {formatLakh(t.total)}</div><div className="muted">Today's Technology For Tomorrow's Environment</div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <Benefit title="Professional quotes in minutes, not hours" items={[["Catalog and prices ready", "No re-typing items for every customer."], ["Brand options", "Offer alternatives by price and availability and win more."], ["Discount control", "Manager approval protects your margin."], ["Know when to follow up", "See if the customer opened the quotation."]]} />

      {dlg === "catalog" && <CatalogDialog onClose={() => setDlg("")} onPick={(p) => { upd({ lines: [...f.lines, { id: uidL(), product_id: p.id, sku: p.sku, unit: p.unit, name: p.name, description: p.category, brand: p.brand || "Standard", qty: 1, price: p.sale_price }] }); setDlg(""); }} />}
      {dlg === "send" && (
        <Dialog open onOpenChange={(o) => !o && setDlg("")}>
          <DialogContent>
            <DialogHeader><DialogTitle>Send {q.number} v{q.version}</DialogTitle><DialogDescription>Opens your email or WhatsApp with the message ready. Automatic email arrives with the Phase 2 backend.</DialogDescription></DialogHeader>
            <div className="fld"><label htmlFor="sq-l">Customer link (records when it is opened)</label><input id="sq-l" className="in" readOnly value={link} onFocus={(e) => e.currentTarget.select()} /></div>
            <div className="fld"><label htmlFor="sq-m">Message</label><textarea id="sq-m" className="in" rows={4} readOnly value={msg} /></div>
            <DialogFooter>
              <button className="btn" type="button" onClick={() => { void navigator.clipboard?.writeText(link); toast.success("Link copied"); }}>Copy link</button>
              <a className="btn" href={`mailto:${q.customer_email ?? ""}?subject=${encodeURIComponent(`Quotation ${q.number} v${q.version} · Smart Water & Technologies`)}&body=${encodeURIComponent(msg)}`}>Email</a>
              <a className="btn pri" target="_blank" rel="noreferrer" href={`${waHref(q.customer_phone) ?? "https://wa.me/"}?text=${encodeURIComponent(msg)}`}>WhatsApp</a>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {dlg === "lost" && <LostDialog onClose={() => setDlg("")} onSave={(reason) => run(() => api.quotations.decide({ id, outcome: "Rejected", reason }), "Marked as lost").then(() => setDlg(""))} />}
      {dlg === "order" && <PickDialog title="Create sales order" desc="Goods will be invoiced from this warehouse." label="Warehouse" options={q.warehouses.map((w) => ({ v: w.id, l: w.name }))} cta="Create order" onClose={() => setDlg("")} onSave={(wh) => run(() => api.quotations.toSalesOrder({ quotation_id: id, warehouse_id: wh }), "Sales order created").then(() => setDlg(""))} />}
      {dlg === "project" && <PickDialog title="Convert to project" desc={`Creates a project with 7 stages and payment milestones from: “${q.terms.payment}”.`} label="Expected delivery" date cta="Create project" onClose={() => setDlg("")} onSave={(d) => run(() => api.quotations.toProject({ id, delivery_on: new Date(`${d}T10:00`).toISOString() }), "Project created").then(async (r) => { setDlg(""); if (r) await navigate({ to: "/admin/crm/projects", search: { id: r.id } }); })} />}
    </>
  );
}

function BrandOptions({ line, index, edit, onChange }: { line: QuoteLine; index: number; edit: boolean; onChange: (o: BrandOption[], pick?: BrandOption) => void }) {
  const opts = line.options ?? [];
  const [n, setN] = useState({ brand: "", price: "", note: "" });
  return (
    <div className="card">
      <div className="ch"><h3>Brand options for item {index + 1}</h3><span className="muted">Customer can choose by price and availability</span></div>
      <div className="g3">
        {opts.map((o) => { const sel = o.brand === line.brand; return (
          <div key={o.id} className="card" style={{ boxShadow: "none", ...(sel ? { border: "2px solid var(--navy)" } : {}) }}>
            <span className={`b ${sel ? "b-navy" : "b-teal"}`}>{o.label}{sel ? " · Selected" : ""}</span>
            <h4 style={{ font: "600 17px Inter,sans-serif", marginTop: 8 }}>{o.brand}</h4>
            <p className="muted">BDT {formatLakh(o.price)} for {line.qty} {line.qty === 1 ? "pc" : "pcs"}</p><p className="muted">{o.note}</p>
            {edit && <div className="row" style={{ marginTop: 8 }}>{!sel && <button type="button" className="lnk" onClick={() => onChange(opts, o)}>Select</button>}<button type="button" className="lnk" onClick={() => onChange(opts.filter((x) => x.id !== o.id))}>Remove</button></div>}
          </div>
        ); })}
        {!opts.length && <p className="muted">No alternatives yet.</p>}
      </div>
      {edit && <form className="row" style={{ marginTop: 12, flexWrap: "wrap" }} onSubmit={(e) => { e.preventDefault(); if (!n.brand || !(Number(n.price) > 0)) { toast.error("Enter brand and total price."); return; } onChange([...opts, { id: uidL(), label: `Option ${String.fromCharCode(65 + opts.length)}`, brand: n.brand, price: Number(n.price), note: n.note }]); setN({ brand: "", price: "", note: "" }); }}>
        <input className="in" aria-label="Option brand" placeholder="Brand" value={n.brand} onChange={(e) => setN({ ...n, brand: e.target.value })} style={{ flex: "1 1 120px" }} />
        <input className="in" aria-label="Option total price" type="number" placeholder={`Total for ${line.qty}`} value={n.price} onChange={(e) => setN({ ...n, price: e.target.value })} style={{ flex: "1 1 120px" }} />
        <input className="in" aria-label="Option note" placeholder="e.g. In stock" value={n.note} onChange={(e) => setN({ ...n, note: e.target.value })} style={{ flex: "1 1 140px" }} />
        <button className="btn" type="submit">Add option</button>
      </form>}
    </div>
  );
}

function CatalogDialog({ onClose, onPick }: { onClose: () => void; onPick: (p: { id: string; sku: string; name: string; brand: string; category: string; unit: string; sale_price: number }) => void }) {
  const [s, setS] = useState("");
  const { data = [], isLoading } = useQuery({ queryKey: ["crm", "catalog-pick", s], queryFn: () => api.products.list({ q: s }) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add from catalog</DialogTitle><DialogDescription>Selling prices only. Purchase costs are never shown here.</DialogDescription></DialogHeader>
        <input className="in" autoFocus aria-label="Search products" placeholder="Search name or SKU" value={s} onChange={(e) => setS(e.target.value)} />
        <ul className="rows" style={{ maxHeight: 340, overflow: "auto" }}>
          {data.slice(0, 30).map((p) => <li key={p.id}><div className="g"><b>{p.name}</b><small>{p.sku} · {p.brand} · {p.stock_total} in stock</small></div><button className="btn" type="button" onClick={() => onPick(p)}>BDT {formatLakh(p.sale_price)}</button></li>)}
          {isLoading && <li className="muted">Loading…</li>}
          {!isLoading && !data.length && <li className="muted">No products found.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function LostDialog({ onClose, onSave }: { onClose: () => void; onSave: (r: string) => void }) {
  const [r, setR] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Why was this quotation lost?</DialogTitle><DialogDescription>The reason feeds the “Why deals were lost” report.</DialogDescription></DialogHeader>
        <div className="tabs" role="radiogroup" aria-label="Lost reason" style={{ flexWrap: "wrap" }}>{LOST_REASONS.map((x) => <button key={x} type="button" role="radio" aria-checked={r === x} className={`tab${r === x ? " on" : ""}`} onClick={() => setR(x)}>{x}</button>)}</div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={!r} onClick={() => onSave(r)}>Mark lost</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PickDialog({ title, desc, label, options, date, cta, onClose, onSave }: { title: string; desc: string; label: string; options?: { v: string; l: string }[]; date?: boolean; cta: string; onClose: () => void; onSave: (v: string) => void }) {
  const [v, setV] = useState(date ? new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10) : options?.[0]?.v ?? "");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{desc}</DialogDescription></DialogHeader>
        <div className="fld"><label htmlFor="pk">{label}</label>{date ? <input id="pk" type="date" className="in" value={v} onChange={(e) => setV(e.target.value)} /> : <select id="pk" className="in" value={v} onChange={(e) => setV(e.target.value)}>{options?.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>}</div>
        {date && <p className="muted">{formatDate(new Date(v || Date.now()))}</p>}
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={!v} onClick={() => onSave(v)}>{cta}</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
