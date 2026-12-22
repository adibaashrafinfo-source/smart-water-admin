// Quotation PDF (A4) with jsPDF + autotable: logo, items, brand options, terms, totals and signature block.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatLakh, formatDate } from "@/lib/rules/money";

export interface PdfQuote {
  number: string; version: number; customer: string; contact?: string | undefined; valid_until: string; created_at: string; owner?: string | undefined;
  lines: { name: string; description?: string | undefined; brand: string; qty: number; price: number; options?: { label: string; brand: string; price: number; note: string }[] | undefined }[];
  terms: { delivery: string; payment: string; warranty: string };
  totals: { subtotal: number; discount_pct: number; discount: number; vat_rate: number; vat: number; total: number };
}
const RED: [number, number, number] = [79, 168, 63];
const NAVY: [number, number, number] = [15, 91, 168];
const MUT: [number, number, number] = [100, 110, 130];

export function quotePdf(q: PdfQuote) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  doc.setFillColor(...RED); doc.rect(0, 0, W, 32, "F");
  doc.setFillColor(255, 255, 255); doc.roundedRect(16, 9, 14, 14, 3, 3, "F");
  doc.setTextColor(...RED); doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("SW", 23, 18, { align: "center" });
  doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.text("Smart Water & Technologies", 34, 15);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.text("Today's Technology For Tomorrow's Environment", 34, 21);
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.text("QUOTATION", W - 16, 17, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.text(`${q.number} · v${q.version}`, W - 16, 24, { align: "right" });

  doc.setTextColor(...MUT); doc.setFontSize(8); doc.setFont("helvetica", "bold");
  doc.text("TO", 16, 42); doc.text("DATE", 120, 42); doc.text("VALID UNTIL", 160, 42);
  doc.setTextColor(10, 37, 64); doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text(q.customer, 16, 48); if (q.contact) doc.text(`Attn: ${q.contact}`, 16, 53);
  doc.text(formatDate(q.created_at), 120, 48); doc.text(formatDate(q.valid_until), 160, 48);

  autoTable(doc, {
    startY: 60, head: [["#", "Item", "Brand", "Qty", "Unit price", "Total (BDT)"]],
    body: q.lines.map((l, i) => [String(i + 1), l.description ? `${l.name}\n${l.description}` : l.name, l.brand, String(l.qty), formatLakh(l.price), formatLakh(l.qty * l.price)]),
    styles: { fontSize: 9 }, headStyles: { fillColor: NAVY }, columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
  });
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  const tot: [string, string][] = [["Subtotal", formatLakh(q.totals.subtotal)], [`Discount (${q.totals.discount_pct}%)`, `- ${formatLakh(q.totals.discount)}`], [`VAT (${q.totals.vat_rate}%)`, formatLakh(q.totals.vat)]];
  doc.setFontSize(10);
  for (const [k, v] of tot) { doc.setTextColor(...MUT); doc.text(k, 140, y); doc.setTextColor(10, 37, 64); doc.text(v, W - 16, y, { align: "right" }); y += 6; }
  doc.setFont("helvetica", "bold"); doc.setTextColor(...NAVY); doc.setFontSize(12); doc.text("Total (BDT)", 140, y + 2); doc.text(formatLakh(q.totals.total), W - 16, y + 2, { align: "right" });
  y += 12;

  const withOpts = q.lines.map((l, i) => ({ l, i })).filter((x) => x.l.options?.length);
  for (const { l, i } of withOpts) {
    autoTable(doc, { startY: y, head: [[`Brand options for item ${i + 1}: ${l.name}`, "Brand", "Price", "Note"]], body: l.options!.map((o) => [o.label + (o.brand === l.brand ? " · Selected" : ""), o.brand, `BDT ${formatLakh(o.price)}`, o.note]), styles: { fontSize: 8.5 }, headStyles: { fillColor: [10, 110, 155] } });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }
  autoTable(doc, { startY: y, head: [["Terms", ""]], body: [["Delivery time", q.terms.delivery], ["Payment", q.terms.payment], ["Warranty", q.terms.warranty]], styles: { fontSize: 8.5 }, headStyles: { fillColor: NAVY }, columnStyles: { 0: { cellWidth: 40, fontStyle: "bold" } } });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;
  if (y > 270) { doc.addPage(); y = 40; }
  doc.setDrawColor(...MUT); doc.line(16, y, 76, y); doc.line(W - 76, y, W - 16, y);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(...MUT);
  doc.text(`For Smart Water & Technologies${q.owner ? ` · ${q.owner}` : ""}`, 16, y + 5); doc.text("Customer acceptance", W - 16, y + 5, { align: "right" });
  doc.save(`${q.number}-v${q.version}.pdf`);
}
