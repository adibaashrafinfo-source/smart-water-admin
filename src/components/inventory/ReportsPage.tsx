import { useState } from "react";
import { useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { ShoppingCart, Box, TrendingUp, FileText } from "lucide-react";
import { api } from "@/api";
import type { ReportType } from "@/api/mock/sales-ops";
import { formatLakh } from "@/lib/rules/money";
import { shortLakh } from "@/lib/rules/stock";
import { SideDrawer } from "@/components/admin/overlays";
import { Benefit } from "./ProductsPage";
import { Bars, err } from "./shared";

const RANGES = [7, 30, 90, 365] as const;
type Table = { title: string; columns: string[]; rows: (string | number)[][] };
const cell = (v: string | number) => (typeof v === "number" ? (Number.isInteger(v) && Math.abs(v) < 10000 ? String(v) : formatLakh(v)) : v);

async function exportExcel(tables: Table[], name: string) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const t of tables) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.columns, ...t.rows]), t.title.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 31));
  XLSX.writeFile(wb, `${name}.xlsx`);
}
async function exportPdf(tables: Table[], name: string, subtitle: string) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  tables.forEach((t, i) => {
    if (i) doc.addPage();
    doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.setTextColor(15, 91, 168); doc.text(`Smart Water & Technologies · ${t.title}`, 40, 46);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(90); doc.text(subtitle, 40, 62);
    autoTable(doc, { startY: 76, head: [t.columns], body: t.rows.map((r) => r.map(cell)), styles: { fontSize: 8.5 }, headStyles: { fillColor: [15, 91, 168] } });
  });
  doc.save(`${name}.pdf`);
}

export function ReportsPage() {
  const [days, setDays] = useState<number>(30);
  const { data: s } = useSuspenseQuery({ queryKey: ["inventory", "reports", days], queryFn: () => api.reports.summary({ days }) });
  const [open, setOpen] = useState<ReportType | null>(null);
  const [busy, setBusy] = useState(false);
  const cost = "profit" in s ? s : undefined;
  const sub = `Last ${days} days · printed ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`;

  async function exportAll(kind: "xlsx" | "pdf") {
    setBusy(true);
    try {
      const types: ReportType[] = ["top_products", "sales_register", ...s.reports.map((r) => r.type).filter((t) => t !== "sales_register"), "dead_stock"];
      const tables = await Promise.all(types.map((type) => api.reports.table({ type, days })));
      if (kind === "xlsx") await exportExcel(tables, `uh-reports-${days}d`); else await exportPdf(tables, `uh-reports-${days}d`, sub);
    } catch (e) { err(e); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">10 · Reports</div>
          <h1>Profit, stock and tax reports</h1>
          <p>Decision-ready numbers by product, category, warehouse and cashier. Filter by date, then export to Excel or PDF.</p>
        </div>
        <div className="acts">
          <select className="btn" aria-label="Date range" value={days} onChange={(e) => setDays(Number(e.target.value))}>{RANGES.map((r) => <option key={r} value={r}>{r === 365 ? "Last 12 months" : `Last ${r} days`}</option>)}</select>
          <button className="btn" type="button" disabled={busy} onClick={() => exportAll("xlsx")}>Export Excel</button>
          <button className="btn pri" type="button" disabled={busy} onClick={() => exportAll("pdf")}>Export PDF</button>
        </div>
      </div>

      <section className="g4">
        <div className="card kpi"><div className="l">Sales<span className="ico t-red"><ShoppingCart className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(s.sales)}</div><div className="d">Before VAT</div></div>
        {cost && <div className="card kpi"><div className="l">Cost of goods sold<span className="ico t-navy"><Box className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(cost.cogs)}</div><div className="d">At landed purchase price</div></div>}
        {cost && <div className="card kpi"><div className="l">Gross profit<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(cost.profit)}</div><div className="d">{cost.margin}% margin</div></div>}
        <div className="card kpi"><div className="l">VAT collected<span className="ico t-warn"><FileText className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(s.vat)}</div><div className="d">{s.vat_rate}% on sales</div></div>
      </section>

      <section className="g2">
        <div className="card"><div className="ch"><h3>Sales by category</h3><span className="b b-gray">BDT lakh</span></div><Bars rows={s.sales_by_category} /></div>
        {cost && <div className="card"><div className="ch"><h3>Profit by category</h3><span className="b b-gray">BDT lakh</span></div><Bars rows={cost.profit_by_category} red /></div>}
      </section>

      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Top 5 products by sales</h3><span className="muted">Last {days} days</span></div>
          <div className="scroll">
            <table className="tbl tight" style={{ minWidth: 600 }}>
              <thead><tr><th>Product</th><th className="num">Qty sold</th><th className="num">Sales</th>{cost && <><th className="num">Cost</th><th className="num">Profit</th><th className="num">Margin</th></>}</tr></thead>
              <tbody>
                {s.top.map((t) => (
                  <tr key={t.name}><td><b>{t.name}</b></td><td className="num">{formatLakh(t.qty)}</td><td className="num">{formatLakh(t.sales)}</td>
                    {"cost" in t && <><td className="num">{formatLakh(t.cost ?? 0)}</td><td className="num">{formatLakh(t.profit ?? 0)}</td><td className="num">{(t.margin ?? 0).toFixed(1)}%</td></>}</tr>
                ))}
                <tr style={{ background: "#F4F8FC" }}><td><b>Total, top 5</b></td><td /><td className="num"><b>{formatLakh(s.top_total.sales)}</b></td>
                  {"cost" in s.top_total && <><td className="num"><b>{formatLakh(s.top_total.cost ?? 0)}</b></td><td className="num"><b>{formatLakh(s.top_total.profit ?? 0)}</b></td><td className="num"><b>{(s.top_total.margin ?? 0).toFixed(1)}%</b></td></>}</tr>
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack narrow">
          <div className="card">
            <div className="ch"><h3>Available reports</h3></div>
            <ul className="rows">{s.reports.map((r) => <li key={r.type}><div className="g"><b>{r.title}</b></div><button className="lnk" type="button" onClick={() => setOpen(r.type)}>Open</button></li>)}</ul>
          </div>
          <div className="card">
            <div className="ch"><h3>Dead stock</h3></div>
            <ul className="rows"><li><div className="g"><b>No sale in 90 days</b><small>{s.dead.count} items{"value" in s.dead && s.dead.value !== undefined ? ` · BDT ${shortLakh(s.dead.value)} tied up` : ""}</small></div><button className="lnk" type="button" onClick={() => setOpen("dead_stock")}>View</button></li></ul>
          </div>
        </div>
      </section>

      <Benefit title="Know which products really make money" items={[["Real profit, not guesses", "Sales minus landed cost, per product and category."], ["Buy smarter", "Fast movers and dead stock guide the next purchase order."], ["VAT ready", "Monthly VAT summary for your accountant."], ["Meeting-ready exports", "Excel or PDF for owners, banks and auditors."]]} />

      {open && <ReportDrawer type={open} days={days} sub={sub} onClose={() => setOpen(null)} />}
    </>
  );
}

function ReportDrawer({ type, days, sub, onClose }: { type: ReportType; days: number; sub: string; onClose: () => void }) {
  const { data: t, error } = useQuery({ queryKey: ["inventory", "report", type, days], queryFn: () => api.reports.table({ type, days }) });
  return (
    <SideDrawer open onOpenChange={(o) => !o && onClose()} title={t?.title ?? "Report"} description={sub}
      footer={t ? <><button className="btn" type="button" onClick={() => exportExcel([t], `uh-${type}`)}>Export Excel</button><button className="btn pri" type="button" onClick={() => exportPdf([t], `uh-${type}`, sub)}>Export PDF</button></> : undefined}>
      {error ? <p className="muted">{error.message}</p> : !t ? <p className="muted">Loading…</p> : (
        <div className="scroll">
          <table className="tbl tight">
            <thead><tr>{t.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              {t.rows.slice(0, 200).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === "number" ? "num" : undefined}>{cell(v)}</td>)}</tr>)}
              {!t.rows.length && <tr><td colSpan={t.columns.length} className="muted" style={{ textAlign: "center", padding: 24 }}>Nothing in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </SideDrawer>
  );
}
