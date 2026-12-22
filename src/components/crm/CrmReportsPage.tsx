import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { api } from "@/api";
import { lakhCr } from "@/lib/rules/crm";
import { Bars, err } from "@/components/inventory/shared";
import { Benefit } from "@/components/inventory/ProductsPage";

type Table = { title: string; columns: string[]; rows: (string | number)[][] };
const cr = (n: number) => (n / 1e7).toFixed(2);
const L = (n: number) => `${(n / 1e5).toFixed(1)} L`;

export function CrmReportsPage() {
  const [f, setF] = useState<{ months: number; branch?: string | undefined; product?: string | undefined }>({ months: 6 });
  const { data: d } = useSuspenseQuery({ queryKey: ["crm", "reports", f], queryFn: () => api.reports.crm(f) });
  const [busy, setBusy] = useState(false);
  const tables: Table[] = [
    { title: "KPIs", columns: ["Measure", "Value"], rows: [["Lead to won rate", `${d.kpi.lead_rate}% (${d.kpi.won} of ${d.kpi.leads})`], ["Quotation win rate", `${d.kpi.quote_rate}% (${d.kpi.quotes_won} of ${d.kpi.quotes})`], ["Average deal size (BDT)", L(d.kpi.avg_deal)], ["Average days to close", d.kpi.avg_days]] },
    { title: "Revenue by product group (BDT crore)", columns: ["Group", "Revenue"], rows: d.by_product.map((r) => [r.name, cr(r.value)]) },
    { title: "Revenue by industry (BDT crore)", columns: ["Industry", "Revenue"], rows: d.by_industry.map((r) => [r.name, cr(r.value)]) },
    { title: "Why deals were lost", columns: ["Reason", "Deals"], rows: d.lost.map((r) => [r.name, r.value]) },
    { title: "Salesperson performance", columns: ["Name", "Leads", "Quotations", "Won", "Revenue (BDT)", "Conversion"], rows: d.people.map((p) => [p.name, p.leads, p.quotations, p.won, L(p.revenue), `${p.conversion}%`]) },
    { title: "Branch comparison", columns: ["Branch", "Leads", "Won", "Revenue (BDT Cr)"], rows: d.branches.map((b) => [b.name, b.leads, b.won, cr(b.revenue)]) },
  ];
  async function exp(kind: "xlsx" | "pdf") {
    setBusy(true);
    try {
      if (kind === "xlsx") {
        const XLSX = await import("xlsx"); const wb = XLSX.utils.book_new();
        for (const t of tables) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.columns, ...t.rows]), t.title.slice(0, 30).replace(/[\\/?*[\]:]/g, ""));
        XLSX.writeFile(wb, `uh-crm-report-${f.months}m.xlsx`);
      } else {
        const { jsPDF } = await import("jspdf"); const autoTable = (await import("jspdf-autotable")).default;
        const doc = new jsPDF({ unit: "pt", format: "a4" });
        doc.setFontSize(16); doc.text("Smart Water & Technologies · Business reports", 40, 48); doc.setFontSize(9); doc.text(`Last ${f.months} months${f.branch ? ` · ${f.branch === "br-ctg" ? "Chattogram" : "Dhaka"}` : ""}${f.product ? ` · ${f.product}` : ""}`, 40, 64);
        let y = 80;
        for (const t of tables) { autoTable(doc, { startY: y, head: [[t.title, ...t.columns.slice(1).map(() => "")], t.columns], body: t.rows.map((r) => r.map(String)), styles: { fontSize: 8.5 }, headStyles: { fillColor: [15, 91, 168] } }); y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16; }
        doc.save(`uh-crm-report-${f.months}m.pdf`);
      }
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">10 · Reports &amp; Analytics</div><h1>Business reports</h1><p>{d.scoped ? "Your own leads and quotations." : "Where revenue comes from, who is selling and why deals are lost."}</p></div>
        <div className="acts">
          <select className="btn" aria-label="Date range" value={f.months} onChange={(e) => setF({ ...f, months: Number(e.target.value) })}><option value={1}>Last month</option><option value={3}>Last 3 months</option><option value={6}>Last 6 months</option><option value={12}>Last 12 months</option></select>
          <select className="btn" aria-label="Branch" value={f.branch ?? ""} onChange={(e) => setF({ ...f, branch: e.target.value || undefined })}><option value="">All branches</option><option value="br-dhk">Dhaka</option><option value="br-ctg">Chattogram</option></select>
          <select className="btn" aria-label="Product" value={f.product ?? ""} onChange={(e) => setF({ ...f, product: e.target.value || undefined })}><option value="">All products</option>{d.groups.map((g) => <option key={g}>{g}</option>)}</select>
          <button className="btn" type="button" disabled={busy} onClick={() => exp("xlsx")}>Export Excel</button>
          <button className="btn pri" type="button" disabled={busy} onClick={() => exp("pdf")}>Export PDF</button>
        </div>
      </div>
      <section className="g4">
        <div className="card kpi"><div className="l">Lead to won rate</div><div className="v">{d.kpi.lead_rate}%</div><div className="d">{d.kpi.won} won from {d.kpi.leads} leads</div></div>
        <div className="card kpi"><div className="l">Quotation win rate</div><div className="v">{d.kpi.quote_rate}%</div><div className="d">{d.kpi.quotes_won} won from {d.kpi.quotes} quotations</div></div>
        <div className="card kpi"><div className="l">Average deal size</div><div className="v">{lakhCr(d.kpi.avg_deal)}</div><div className="d">BDT</div></div>
        <div className="card kpi"><div className="l">Average days to close</div><div className="v">{d.kpi.avg_days}</div><div className="d">From first inquiry</div></div>
      </section>
      <section className="g2">
        <div className="card"><div className="ch"><h3>Revenue by product group</h3><span className="b b-gray">BDT crore</span></div><Bars rows={d.by_product} fmt={cr} />{!d.by_product.length && <p className="muted">No won deals in this range.</p>}</div>
        <div className="card"><div className="ch"><h3>Revenue by industry</h3><span className="b b-gray">BDT crore</span></div><Bars rows={d.by_industry} fmt={cr} />{!d.by_industry.length && <p className="muted">No won deals in this range.</p>}</div>
      </section>
      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Salesperson performance</h3></div>
          <div className="scroll"><table className="tbl" style={{ minWidth: 560 }}><thead><tr><th>Name</th><th className="num">Leads</th><th className="num">Quotations</th><th className="num">Won</th><th className="num">Revenue (BDT)</th><th className="num">Conversion</th></tr></thead>
            <tbody>{d.people.map((p) => <tr key={p.name}><td><b>{p.name}</b></td><td className="num">{p.leads}</td><td className="num">{p.quotations}</td><td className="num">{p.won}</td><td className="num">{L(p.revenue)}</td><td className="num">{p.conversion}%</td></tr>)}</tbody></table></div>
        </div>
        <div className="stack narrow">
          <div className="card"><div className="ch"><h3>Why deals were lost</h3></div><Bars rows={d.lost} red fmt={(n) => String(n)} />{!d.lost.length && <p className="muted">No lost deals.</p>}</div>
          <div className="card"><div className="ch"><h3>Branch comparison</h3></div><ul className="rows">{d.branches.map((b) => <li key={b.name}><div className="g"><b>{b.name}</b><small>{b.leads} leads · {b.won} won</small></div><b>BDT {cr(b.revenue)} Cr</b></li>)}</ul></div>
        </div>
      </section>
      <Benefit title="Decide with numbers, not guesses" items={[["Best products", "See which systems bring revenue."], ["Best industries", "Focus sales where it pays."], ["Team performance", "Coach with clear conversion rates."], ["Fix lost deals", "Know if price or competitors cost you."]]} />
    </>
  );
}
