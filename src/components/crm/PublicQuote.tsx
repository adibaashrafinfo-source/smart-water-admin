import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import { formatLakh, formatDate } from "@/lib/rules/money";

export function PublicQuote({ token }: { token: string }) {
  const { data: q, error, isLoading, refetch } = useQuery({ queryKey: ["public-quote", token], queryFn: () => api.quotations.publicView({ token }), retry: false });
  const [msg, setMsg] = useState("");
  if (isLoading) return <main style={{ padding: 40, textAlign: "center" }}>Loading quotation…</main>;
  if (error || !q) return <main style={{ padding: 40, textAlign: "center" }}><h1>Quotation not found</h1><p>This link is not valid or has been replaced by a newer version. Please contact Smart Water & Technologies.</p></main>;
  async function accept() { try { await api.quotations.publicAccept({ token }); setMsg("Thank you. We have received your acceptance and will contact you shortly."); await refetch(); } catch (e) { setMsg(e instanceof Error ? e.message : "Could not accept."); } }
  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: "24px 16px", fontFamily: "Inter, sans-serif" }}>
      <div style={{ background: "linear-gradient(120deg,#4FA83F,#2F7D32)", color: "#fff", padding: "18px 22px", borderRadius: 14 }}>
        <div style={{ font: "600 22px Oswald,sans-serif" }}>Smart Water & Technologies · Quotation</div>
        <div style={{ opacity: 0.9 }}>{q.number} · Version {q.version} · Valid until {formatDate(q.valid_until)}</div>
      </div>
      <p style={{ marginTop: 16 }}><b>To:</b> {q.customer}{q.contact ? ` · Attn: ${q.contact}` : ""}</p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12, fontSize: 14 }}>
          <thead><tr style={{ textAlign: "left", borderBottom: "2px solid #0F5BA8" }}><th>#</th><th>Item</th><th>Brand</th><th style={{ textAlign: "right" }}>Qty</th><th style={{ textAlign: "right" }}>Unit price</th><th style={{ textAlign: "right" }}>Total (BDT)</th></tr></thead>
          <tbody>{q.lines.map((l, i) => <tr key={i} style={{ borderBottom: "1px solid #E0E8F1" }}><td style={{ padding: 8 }}>{i + 1}</td><td><b>{l.name}</b>{l.description && <div style={{ color: "#566175", fontSize: 12 }}>{l.description}</div>}{l.options?.length ? <div style={{ fontSize: 12, color: "#0A6E9B" }}>Options: {l.options.map((o) => `${o.brand} BDT ${formatLakh(o.price)} (${o.note})`).join(" · ")}</div> : null}</td><td>{l.brand}</td><td style={{ textAlign: "right" }}>{l.qty}</td><td style={{ textAlign: "right" }}>{formatLakh(l.price)}</td><td style={{ textAlign: "right" }}>{formatLakh(l.qty * l.price)}</td></tr>)}</tbody>
        </table>
      </div>
      <div style={{ marginLeft: "auto", maxWidth: 320, marginTop: 16, display: "grid", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal</span><b>{formatLakh(q.totals.subtotal)}</b></div>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>Discount ({q.totals.discount_pct}%)</span><b>− {formatLakh(q.totals.discount)}</b></div>
        <div style={{ display: "flex", justifyContent: "space-between" }}><span>VAT ({q.totals.vat_rate}%)</span><b>{formatLakh(q.totals.vat)}</b></div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 18, color: "#0F5BA8" }}><b>Total (BDT)</b><b>{formatLakh(q.totals.total)}</b></div>
      </div>
      <h2 style={{ font: "600 18px Oswald,sans-serif", marginTop: 24 }}>Terms</h2>
      <p><b>Delivery:</b> {q.terms.delivery}<br /><b>Payment:</b> {q.terms.payment}<br /><b>Warranty:</b> {q.terms.warranty}</p>
      <div style={{ marginTop: 20 }}>
        {q.status === "Sent" ? <button type="button" onClick={accept} style={{ background: "#0F5BA8", color: "#fff", padding: "12px 22px", borderRadius: 10, fontWeight: 600, minHeight: 44 }}>Accept this quotation</button> : <p><b>Status:</b> {q.status === "Approved" ? "Accepted" : q.status}</p>}
        {msg && <p role="status" style={{ marginTop: 10 }}>{msg}</p>}
      </div>
      <p style={{ color: "#566175", marginTop: 24, fontSize: 13 }}>{q.company.name} · {q.company.phone} · {q.company.email}</p>
    </main>
  );
}
