import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download, Link2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import type { InvoiceView } from "@/api/mock/sales";
import { formatLakh, formatDate, amountInWords } from "@/lib/rules/money";
import { useAuth } from "@/hooks/useAuth";
import { hasAny } from "@/lib/rules/roles";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "./ProductsPage";
import { downloadInvoicePdf, printInvoicePdf, type PdfOptions, type PdfInvoice } from "./invoicePdf";
import logo from "@/assets/uh-logo.png.asset.json";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");
export const invoiceOptions = (id: string) => ({ queryKey: ["sales", "invoice", id], queryFn: () => api.sales.get({ id }) });
const METHODS = ["Cash", "bKash", "Nagad", "Card", "Bank"] as const;
const time = (iso: string) => `${formatDate(iso).slice(0, 6)}, ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;

export function toPdf(v: Pick<InvoiceView, "number" | "created_at" | "warehouse" | "status" | "customer" | "lines" | "subtotal" | "discount" | "taxable" | "vat_rate" | "vat" | "total" | "paid" | "balance" | "methods" | "company"> & { payments: { method: string; amount: number; at: string }[] }): PdfInvoice {
  return { ...v, lines: v.lines.map((l) => ({ name: l.name, sku: l.sku, qty: l.qty, price: l.price, amount: l.amount })) };
}

/** The A4 paper preview, shared by the admin invoice screen and the public share page. */
export function InvoicePaper({ v, o }: { v: Parameters<typeof toPdf>[0]; o: PdfOptions }) {
  const challan = o.size === "challan";
  const stampColor = v.status === "PAID" ? "var(--ok)" : v.status === "PARTIAL" ? "var(--warn)" : "var(--red)";
  return (
    <article className="paper" style={o.size === "thermal" ? { maxWidth: 360, margin: "0 auto" } : undefined}>
      <div className="hd">
        <div className="co">{o.showLogo && <img className="invoice-logo" src={logo.url} alt="Smart Water & Technologies" />}<div><b>{v.company.legal_name}</b><span>{v.company.tagline}</span></div></div>
        <div style={{ textAlign: "right" }}><h2>{challan ? "CHALLAN" : "INVOICE"}</h2><div>{v.number}</div></div>
      </div>
      <div className="bd">
        <div className="meta">
          <div><small className="muted">BILLED TO</small><b>{v.customer.name}</b>{v.customer.address && <span>{v.customer.address}<br /></span>}{v.customer.phone && <span>{v.customer.phone}</span>}</div>
          <div><small className="muted">{challan ? "DATE" : "INVOICE DATE"}</small><b>{formatDate(v.created_at)}</b><span>Issued from {v.warehouse}</span></div>
          {!challan && <div><small className="muted">PAYMENT</small><b>{v.status === "PAID" ? "Paid in full" : v.status === "PARTIAL" ? "Partly paid" : "Payment due"}</b><span>{v.methods.join(" + ") || "—"}</span><div style={{ marginTop: 10 }}><span className="stamp" style={{ borderColor: stampColor, color: stampColor }}>{v.status}</span></div></div>}
        </div>
        <div className="scroll">
          <table className="tbl">
            <thead><tr><th>#</th><th>Description</th><th className="num">Qty</th>{!challan && <><th className="num">Unit price</th><th className="num">Amount</th></>}</tr></thead>
            <tbody>
              {v.lines.map((l, i) => (
                <tr key={l.product_id + i}><td>{i + 1}</td><td>{o.skuOnly ? <b>{l.sku}</b> : <><b>{l.name}</b><div className="muted">{l.sku}</div></>}</td><td className="num">{l.qty}</td>{!challan && <><td className="num">{formatLakh(l.price)}</td><td className="num">{formatLakh(l.amount)}</td></>}</tr>
              ))}
            </tbody>
          </table>
        </div>
        {!challan && (
          <div className="sumbox">
            <div><span>Subtotal</span><b>{formatLakh(v.subtotal)}</b></div>
            {!!v.discount && <div><span>Discount</span><b>– {formatLakh(v.discount)}</b></div>}
            {o.showVat && <><div><span>Taxable amount</span><b>{formatLakh(v.taxable)}</b></div><div><span>VAT {v.vat_rate}%</span><b>{formatLakh(v.vat)}</b></div></>}
            <div className="grand"><span>Total (BDT)</span><span>{formatLakh(v.total)}</span></div>
            <div><span>Paid</span><b>{formatLakh(v.paid)}</b></div>
            <div><span>Balance due</span><b>{formatLakh(v.balance)}</b></div>
          </div>
        )}
        {!challan && <p className="muted">Amount in words: {amountInWords(v.total)}.</p>}
        <div><small className="muted">NOTES</small><p>{v.company.notes}</p></div>
        {o.showTerms && <div><small className="muted">TERMS</small><p>{v.company.terms}</p></div>}
      </div>
      <div className="fo"><span>Computer generated invoice · no signature needed</span><span>{v.company.phone} · {v.company.email} · {v.company.website}</span></div>
    </article>
  );
}

export function InvoicePage({ id }: { id: string }) {
  const { data: v } = useSuspenseQuery(invoiceOptions(id));
  const client = useQueryClient();
  const { roles } = useAuth();
  const [o, setO] = useState<PdfOptions>({ size: "a4", showVat: true, showLogo: true, showTerms: true, skuOnly: false });
  const [link, setLink] = useState<string | null>(null);
  const [addPay, setAddPay] = useState(false);
  const [ret, setRet] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["sales", "invoice", id] });
  const pdf = toPdf(v);

  async function shareUrl() {
    const r = await api.sales.shareLink({ invoice_id: v.id });
    const url = `${window.location.origin}/i/${r.token}`;
    setLink(url);
    return url;
  }
  async function whatsapp() {
    try { const url = await shareUrl(); window.open(`https://wa.me/?text=${encodeURIComponent(`Invoice ${v.number} from ${v.company.legal_name}, total BDT ${formatLakh(v.total)}: ${url}`)}`, "_blank", "noopener"); } catch (e) { err(e); }
  }
  async function email() {
    try {
      const url = await shareUrl();
      window.location.href = `mailto:?subject=${encodeURIComponent(`Invoice ${v.number}`)}&body=${encodeURIComponent(`Dear customer,\n\nYour invoice ${v.number} (BDT ${formatLakh(v.total)}) is here: ${url}\n\nThank you,\n${v.company.legal_name}`)}`;
      toast.info("Your email app opens with the link. Automatic email sending comes with the real server.");
    } catch (e) { err(e); }
  }
  async function copyLink() {
    try { const url = await shareUrl(); await navigator.clipboard?.writeText(url).catch(() => undefined); toast.success("Secure link copied. It works for 30 days."); } catch (e) { err(e); }
  }
  async function challan() {
    try { const d = await api.sales.createChallan({ invoice_id: v.id }); toast.success(`${d.number} created`); await refresh(); downloadInvoicePdf({ ...pdf, number: d.number }, { ...o, size: "challan" }); } catch (e) { err(e); }
  }

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">03 · Invoice</div>
          <h1>Invoice {v.number}</h1>
          <p>{v.status === "PAID" ? "The sale is complete." : `BDT ${formatLakh(v.balance)} is still due.`} Download the PDF, print it, or send it to the customer straight from here.</p>
        </div>
        <div className="acts">
          {hasAny(roles, ["admin", "cashier"]) && <Link className="btn" to="/admin/inventory/pos">New sale</Link>}
          <button className="btn pri" type="button" onClick={() => downloadInvoicePdf(pdf, o)}><Download className="i" /> Download PDF</button>
        </div>
      </div>

      <div className="split">
        <div className="wide"><InvoicePaper v={v} o={o} /></div>
        <div className="stack narrow">
          <section className="card">
            <div className="ch"><h3>Download and share</h3></div>
            <div className="stack" style={{ gap: 10 }}>
              <button className="btn pri xl" type="button" onClick={() => downloadInvoicePdf(pdf, o)}><Download className="i" /> Download PDF</button>
              <div className="row" style={{ gap: 8, display: "grid", gridTemplateColumns: "repeat(3,1fr)" }}>
                <button className="btn sm" type="button" onClick={() => printInvoicePdf(pdf, o)}>Print</button>
                <button className="btn sm" type="button" onClick={whatsapp}>WhatsApp</button>
                <button className="btn sm" type="button" onClick={email}>Email</button>
              </div>
              <button type="button" className="link-card" onClick={copyLink} style={{ border: 0, cursor: "pointer", textAlign: "left" }}><Link2 className="i" /> Secure share link, valid 30 days</button>
              {link && <a href={link} target="_blank" rel="noreferrer" className="muted" style={{ wordBreak: "break-all", fontSize: 12 }}>{link}</a>}
              {link && <small className="muted">In this demo the link opens in this browser only.</small>}
            </div>
          </section>
          <section className="card">
            <div className="ch"><h3>Paper size</h3></div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {([["a4", "A4 invoice"], ["thermal", "Thermal 80 mm"], ["challan", "Challan only"]] as const).map(([k, l]) => (
                <button key={k} type="button" className={`btn sm${o.size === k ? " nv" : ""}`} aria-pressed={o.size === k} onClick={() => setO({ ...o, size: k })}>{l}</button>
              ))}
            </div>
            <div className="stack" style={{ gap: 10, marginTop: 14 }}>
              {([["showVat", "Show VAT breakdown"], ["showLogo", "Show company logo"], ["showTerms", "Show warranty terms"], ["skuOnly", "Show SKU codes only"]] as const).map(([k, l]) => (
                <label key={k} className="row" style={{ gap: 10 }}><input type="checkbox" checked={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} /> {l}</label>
              ))}
            </div>
          </section>
          <section className="card">
            <div className="ch"><h3>Payment received</h3>{v.balance > 0 && hasAny(roles, ["admin", "cashier", "accounts"]) && <button className="btn sm" type="button" onClick={() => setAddPay(true)}>+ Add payment</button>}</div>
            <ul className="rows">
              {v.payments.map((p) => <li key={p.id}><div className="g"><b>{p.method}</b><small>{p.reference ? `Ref: ${p.reference}` : time(p.at)}</small></div><b>{formatLakh(p.amount)}</b></li>)}
              {!!v.credit && <li><div className="g"><b>Credit note</b><small>Goods returned</small></div><b>{formatLakh(v.credit)}</b></li>}
              {!v.payments.length && <li className="muted">No payment yet.</li>}
            </ul>
          </section>
          <section className="card">
            <div className="ch"><h3>Related documents</h3></div>
            <ul className="rows">
              <li><div className="g"><b>Delivery challan</b><small>{v.docs.filter((d) => d.kind === "challan").map((d) => d.number).join(", ") || "Print for the delivery man"}</small></div><button className="btn sm" type="button" onClick={challan}>Create</button></li>
              <li><div className="g"><b>Credit note</b><small>{v.docs.filter((d) => d.kind === "credit_note").map((d) => `${d.number} · ${formatLakh(d.amount ?? 0)}`).join(", ") || "If goods come back"}</small></div>{hasAny(roles, ["admin", "accounts", "store_manager"]) && <button className="btn sm" type="button" onClick={() => setRet(true)}>Create</button>}</li>
            </ul>
          </section>
        </div>
      </div>

      <Benefit title="A professional bill that goes out in one click" items={[
        ["Branded PDF invoice", "Logo, VAT, terms and amount in words on every bill."],
        ["Download, print or share", "A4, thermal receipt, WhatsApp or email."],
        ["Payment status on paper", "Paid, partial or due is clear to the customer."],
        ["Re-download any time", "Every past invoice stays searchable by number or customer."],
      ]} />

      <AddPayment open={addPay} onOpenChange={setAddPay} id={v.id} due={v.balance} onDone={refresh} />
      <CreditNote open={ret} onOpenChange={setRet} v={v} onDone={refresh} />
    </>
  );
}

function AddPayment({ open, onOpenChange, id, due, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; id: string; due: number; onDone: () => void }) {
  const [f, setF] = useState<{ method: (typeof METHODS)[number]; amount: number; reference: string }>({ method: "Cash", amount: due, reference: "" });
  async function save() {
    try { await api.sales.receivePayment({ invoice_id: id, ...f }); toast.success("Payment added"); onOpenChange(false); onDone(); } catch (e) { err(e); }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { if (o) setF({ method: "Cash", amount: due, reference: "" }); onOpenChange(o); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add payment</DialogTitle></DialogHeader>
        <div className="stack" style={{ gap: 10 }}>
          <label className="fld"><span>Method</span><select className="in" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value as typeof f.method })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
          <label className="fld"><span>Amount (due {formatLakh(due)})</span><input className="in" type="number" min={0} value={f.amount || ""} onChange={(e) => setF({ ...f, amount: Number(e.target.value) || 0 })} /></label>
          <label className="fld"><span>Reference</span><input className="in" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="Transaction ID or cheque no." /></label>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn pri" type="button" onClick={save}>Save payment</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreditNote({ open, onOpenChange, v, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; v: InvoiceView; onDone: () => void }) {
  const [q, setQ] = useState<Record<string, number>>({});
  async function save() {
    try {
      const d = await api.sales.createReturn({ invoice_id: v.id, lines: Object.entries(q).map(([product_id, qty]) => ({ product_id, qty })) });
      toast.success(`${d.number} created, stock returned`); setQ({}); onOpenChange(false); onDone();
    } catch (e) { err(e); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Credit note: goods returned</DialogTitle></DialogHeader>
        <div className="stack" style={{ gap: 8 }}>
          {v.lines.map((l) => {
            const max = l.qty - l.returned_qty;
            return <label key={l.product_id} className="row" style={{ justifyContent: "space-between", gap: 10 }}><span>{l.name}<br /><small className="muted">sold {l.qty}{l.returned_qty ? `, returned ${l.returned_qty}` : ""}</small></span><input className="in" type="number" min={0} max={max} disabled={!max} value={q[l.product_id] ?? ""} placeholder="0" onChange={(e) => setQ({ ...q, [l.product_id]: Math.min(max, Math.max(0, Math.floor(Number(e.target.value) || 0))) })} style={{ width: 90 }} /></label>;
          })}
        </div>
        <DialogFooter><button className="btn" type="button" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn pri" type="button" onClick={save}>Create credit note</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
