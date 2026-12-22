// Invoice PDF (A4 and 80 mm thermal) with jsPDF + autotable. Layout mirrors the paper preview.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { invoiceLogo, invoicePalette as C } from "./invoiceBrand";
import { formatLakh, formatDate, amountInWords } from "@/lib/rules/money";

export interface PdfInvoice {
  number: string; created_at: string; warehouse: string; status: "PAID" | "PARTIAL" | "DUE" | "DRAFT";
  customer: { name: string; phone?: string | undefined; address?: string | undefined };
  lines: { name: string; sku: string; qty: number; price: number; amount: number }[];
  subtotal: number; discount: number; taxable: number; vat_rate: number; vat: number; total: number; paid: number; balance: number;
  methods: string[]; payments: { method: string; amount: number; at: string }[];
  company: { legal_name: string; tagline: string; phone: string; email: string; website: string; bin: string; notes: string; terms: string };
}
export interface PdfOptions { size: "a4" | "thermal" | "challan"; showVat: boolean; showLogo: boolean; showTerms: boolean; skuOnly: boolean }

const n = (v: number) => formatLakh(v);
const payLabel = (v: PdfInvoice) => v.status === "PAID" ? "Paid in full" : v.status === "PARTIAL" ? "Partly paid" : v.status === "DRAFT" ? "Not yet paid" : "Payment due";
const contact = (v: PdfInvoice) => [v.company.phone, v.company.email, v.company.website].filter((t) => t && !t.startsWith("[")).join("  |  ");

function a4(v: PdfInvoice, o: PdfOptions) {
  const challan = o.size === "challan";
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setProperties({ title: `${v.number} | ${v.company.legal_name}`, subject: challan ? "Delivery challan" : "Customer invoice", author: v.company.legal_name });
  const title = challan ? "DELIVERY CHALLAN" : v.status === "DRAFT" ? "PROFORMA" : "INVOICE";
  const text = (t: string, x: number, y: number, size = 9, bold = false, color = C.ink, right = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.setTextColor(...color);
    doc.text(t, x, y, right ? { align: "right" } : undefined);
  };
  const header = (first: boolean) => {
    doc.setFillColor(...C.red); doc.rect(0, 0, 140, 2.5, "F");
    doc.setFillColor(...C.teal); doc.rect(140, 0, 70, 2.5, "F");
    if (first) {
      if (o.showLogo) doc.addImage(invoiceLogo, "PNG", 16, 10, 26, 27.6);
      const x = o.showLogo ? 47 : 16;
      text(v.company.legal_name, x, 19, 15, true, C.navy);
      doc.setFontSize(8); const tagline = doc.splitTextToSize(v.company.tagline, 88) as string[];
      doc.setTextColor(...C.muted); doc.setFont("helvetica", "normal"); doc.text(tagline, x, 25);
      text(title, 194, 19, challan ? 15 : 23, true, C.navy, true);
      text(v.number, 194, 27, 9, true, C.red, true);
      doc.setDrawColor(...C.line); doc.line(16, 42, 194, 42);
    } else {
      text(v.company.legal_name, 16, 12, 11, true, C.navy);
      text(`${title}  /  ${v.number}`, 194, 12, 9, true, C.navy, true);
    }
  };
  header(true);
  text("BILLED TO", 16, 51, 7.5, true, C.teal);
  text(challan ? "DATE & DISPATCH" : "INVOICE DATE", 85, 51, 7.5, true, C.teal);
  text(challan ? "DELIVER FROM" : "PAYMENT STATUS", 149, 51, 7.5, true, C.teal);
  const wrap = (t: string, x: number, y: number, width: number, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(9);
    const lines = doc.splitTextToSize(t, width) as string[];
    doc.setTextColor(...(bold ? C.ink : C.muted)); doc.text(lines, x, y); return y + lines.length * 4.5;
  };
  let customerEnd = wrap(v.customer.name, 16, 57, 61, true);
  if (v.customer.address) customerEnd = wrap(v.customer.address, 16, customerEnd + 1, 61);
  if (v.customer.phone) customerEnd = wrap(v.customer.phone, 16, customerEnd + 1, 61);
  text(formatDate(v.created_at), 85, 57, 9, true);
  const dateEnd = wrap(`Issued from ${v.warehouse}`, 85, 63, 55);
  text(challan ? v.warehouse : payLabel(v), 149, 57, 9, true);
  let paymentEnd = 62;
  if (!challan) {
    paymentEnd = wrap(v.methods.join(" + ") || "-", 149, 63, 45);
    const statusColor = v.status === "PAID" ? C.paid : v.status === "PARTIAL" ? C.partial : C.red;
    doc.setDrawColor(...statusColor); doc.setLineWidth(0.3); doc.roundedRect(149, paymentEnd + 1, 32, 8, 1, 1);
    doc.setFont("helvetica", "bold"); doc.setFontSize(9);
    doc.setTextColor(...statusColor); doc.text(v.status, 165, paymentEnd + 6.5, { align: "center" });
    paymentEnd += 12;
  }
  autoTable(doc, {
    startY: Math.max(81, customerEnd + 8, dateEnd + 8, paymentEnd + 8),
    head: challan ? [["#", "Description", "Qty"]] : [["#", "Description", "Qty", "Unit price", "Amount (BDT)"]],
    body: v.lines.map((l, i) => challan ? [String(i + 1), o.skuOnly ? l.sku : `${l.name}\n${l.sku}`, String(l.qty)] : [String(i + 1), o.skuOnly ? l.sku : `${l.name}\n${l.sku}`, String(l.qty), n(l.price), n(l.amount)]),
    theme: "plain", margin: { left: 16, right: 16, top: 22, bottom: 30 }, rowPageBreak: "avoid",
    styles: { font: "helvetica", fontSize: 9, cellPadding: 3.5, textColor: C.ink },
    headStyles: { fillColor: C.navy, textColor: C.paper, fontStyle: "bold", fontSize: 8 },
    alternateRowStyles: { fillColor: C.soft },
    bodyStyles: { lineWidth: { bottom: 0.2 }, lineColor: C.line },
    columnStyles: challan ? { 0: { cellWidth: 12, cellPadding: 2 }, 2: { halign: "right", cellWidth: 24 } } : { 0: { cellWidth: 12, cellPadding: 2 }, 2: { halign: "right", cellWidth: 15 }, 3: { halign: "right", cellWidth: 28 }, 4: { halign: "right", cellWidth: 32 } },
    willDrawPage: (data) => { if (data.pageNumber > 1) header(false); },
  });
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  const ensure = (height: number) => { if (y + height > 263) { doc.addPage(); header(false); y = 27; } };
  if (!challan) {
    ensure(79);
    const start = y;
    text("AMOUNT IN WORDS", 16, y + 2, 7.5, true, C.teal);
    wrap(`${amountInWords(v.total)}.`, 16, y + 9, 89);
    text("PAYMENTS RECEIVED", 16, y + 30, 7.5, true, C.teal);
    const summary = v.payments.length ? v.payments.map((p) => `${p.method}: BDT ${n(p.amount)} (${formatDate(p.at)})`).join("\n") : "No payment received";
    // Full payment history is rendered below when it exceeds the summary space.
    wrap(v.payments.length > 3 ? `${v.payments.length} payments received · BDT ${n(v.paid)}` : summary, 16, y + 37, 89);
    const row = (label: string, value: string) => { text(label, 121, y, 9, false, C.muted); text(value, 194, y, 9, true, C.ink, true); y += 6; };
    row("Subtotal", n(v.subtotal));
    if (v.discount) row("Discount", `- ${n(v.discount)}`);
    if (o.showVat) { row("Taxable amount", n(v.taxable)); row(`VAT ${v.vat_rate}%`, n(v.vat)); }
    y += 2; doc.setFillColor(...C.navy); doc.roundedRect(117, y - 4, 77, 13, 1.5, 1.5, "F");
    text("TOTAL BDT", 121, y + 4, 9, true, C.paper); text(n(v.total), 190, y + 4, 15, true, C.paper, true);
    y += 17; row("Paid", n(v.paid)); row("Balance due", n(v.balance));
    y = Math.max(y + 7, start + 65);
    if (v.payments.length > 3) {
      for (const p of v.payments) { ensure(8); text(`${p.method}: BDT ${n(p.amount)} on ${formatDate(p.at)}`, 16, y); y += 6; }
      y += 5;
    }
  } else {
    ensure(40); text("Received the goods above in good condition.", 16, y, 9, false, C.muted); y += 22;
    doc.setDrawColor(...C.line); doc.line(16, y, 76, y); doc.line(134, y, 194, y); y += 5;
    text("Delivered by", 16, y, 8, false, C.muted); text("Received by", 134, y, 8, false, C.muted); y += 12;
  }
  const block = (label: string, value: string) => {
    if (!value) return;
    doc.setFontSize(8.5); const lines = doc.splitTextToSize(value, 178) as string[];
    ensure(15); text(label, 16, y, 7.5, true, C.teal); y += 6;
    for (const line of lines) { ensure(5); text(line, 16, y, 8.5, false, C.muted); y += 4.5; }
    y += 7;
  };
  block("NOTES", v.company.notes);
  if (o.showTerms) block("TERMS & WARRANTY", v.company.terms);
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); doc.setDrawColor(...C.line); doc.line(16, 274, 194, 274);
    text("Thank you for choosing " + v.company.legal_name, 16, 281, 9, true, C.navy);
    text(`${page} / ${pages}`, 194, 281, 8, false, C.muted, true);
    text(contact(v) || v.company.tagline, 16, 287, 7, false, C.muted);
    text("Computer generated document - no signature required", 16, 292, 6.5, false, C.muted);
  }
  return doc;
}

function thermal(v: PdfInvoice, o: PdfOptions) {
  const h = 150 + v.lines.length * 9 + v.payments.length * 5;
  const doc = new jsPDF({ unit: "mm", format: [80, h] });
  let y = 8;
  if (o.showLogo) { doc.addImage(invoiceLogo, "PNG", 30, 4, 20, 21.2); y = 29; }
  const c = (t: string, size = 9, bold = false) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.text(t, 40, y, { align: "center" }); y += size * 0.45 + 1.5; };
  doc.setTextColor(10, 37, 64);
  c(v.company.legal_name, 13, true); c(v.company.tagline, 7); c(v.company.phone, 7); c(`BIN ${v.company.bin}`, 7);
  y += 2; c(v.number, 10, true); c(`${formatDate(v.created_at)} · ${v.warehouse}`, 7.5); c(v.customer.name, 8);
  autoTable(doc, {
    startY: y + 1, margin: { left: 4, right: 4 }, theme: "plain", styles: { fontSize: 7.5, cellPadding: 0.8 },
    head: [["Item", "Qty", "Amt"]], headStyles: { fontStyle: "bold", lineWidth: { bottom: 0.2 }, lineColor: [0, 0, 0] },
    body: v.lines.map((l) => [`${o.skuOnly ? l.sku : l.name}\n@ ${n(l.price)}`, String(l.qty), n(l.amount)]),
    columnStyles: { 1: { halign: "right", cellWidth: 10 }, 2: { halign: "right", cellWidth: 18 } },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  const r = (l: string, val: string, bold = false, size = 8) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.text(l, 4, y); doc.text(val, 76, y, { align: "right" }); y += size * 0.45 + 1.6; };
  r("Subtotal", n(v.subtotal)); if (v.discount) r("Discount", `- ${n(v.discount)}`); if (o.showVat) r(`VAT ${v.vat_rate}%`, n(v.vat));
  r("TOTAL BDT", n(v.total), true, 11);
  for (const p of v.payments) r(p.method, n(p.amount));
  r("Balance due", n(v.balance), true);
  y += 2; c(v.status === "DRAFT" ? "PROFORMA" : v.status, 10, true);
  c("Thank you for your business", 7.5);
  if (o.showTerms) { doc.setFontSize(6.5); const t = doc.splitTextToSize(v.company.terms, 70) as string[]; doc.text(t, 40, y, { align: "center" }); }
  return doc;
}

export function buildInvoicePdf(v: PdfInvoice, o: PdfOptions) {
  return o.size === "thermal" ? thermal(v, o) : a4(v, o);
}
export function downloadInvoicePdf(v: PdfInvoice, o: PdfOptions) {
  buildInvoicePdf(v, o).save(`${v.number}${o.size === "challan" ? "-challan" : o.size === "thermal" ? "-80mm" : ""}.pdf`);
}
export function printInvoicePdf(v: PdfInvoice, o: PdfOptions) {
  const doc = buildInvoicePdf(v, o);
  doc.autoPrint();
  const url = doc.output("bloburl") as unknown as string;
  window.open(url, "_blank");
}
