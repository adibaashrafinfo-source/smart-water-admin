import { toast } from "sonner";
import { api } from "@/api";
import { downloadInvoicePdf } from "./invoicePdf";
import { toPdf } from "./InvoicePage";

export const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong.");
export const dayMon = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "");
export const lakh1 = (n: number) => (n / 1e5).toFixed(1);
export const initials = (name: string) => name.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

/** Horizontal bar list (design `.fn`). Values shown in lakh with one decimal unless `fmt` is given. */
export function Bars({ rows, red, fmt = lakh1 }: { rows: { name: string; value: number }[]; red?: boolean; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="muted">Nothing to show yet.</p>;
  return (
    <div className="fn">
      {rows.map((r) => (
        <div className="r" key={r.name}><span>{r.name}</span><div className="tr"><i className={red ? "rd" : undefined} style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></div><b className="num">{fmt(r.value)}</b></div>
      ))}
    </div>
  );
}

export const payPill = (s: string) => <span className={`b ${s === "Paid" ? "b-ok" : s === "Partial" ? "b-warn" : "b-red"}`}>{s}</span>;

/** Fetch an invoice and download its A4 PDF. */
export async function downloadInvoice(id: string) {
  try {
    const v = await api.sales.get({ id });
    downloadInvoicePdf(toPdf(v), { size: "a4", showVat: true, showLogo: true, showTerms: true, skuOnly: false });
  } catch (e) { err(e); }
}
