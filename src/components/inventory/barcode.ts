// Code128 barcode helpers (browser only). Labels PDF via jsPDF.
import JsBarcode from "jsbarcode";
import { formatLakh } from "@/lib/rules/money";

export interface LabelItem { name: string; barcode: string; price: number; copies: number }
export type LabelSize = "50x25" | "38x25" | "70x35";

export function renderBarcodeSvg(el: SVGSVGElement, value: string) {
  try {
    JsBarcode(el, value || "0000000000", { format: "CODE128", displayValue: false, height: 54, margin: 0, width: 1.6 });
  } catch {
    /* invalid characters: leave previous */
  }
}

function barcodePng(value: string): string {
  const c = document.createElement("canvas");
  JsBarcode(c, value, { format: "CODE128", displayValue: false, height: 60, margin: 0, width: 2 });
  return c.toDataURL("image/png");
}

export async function labelsPdf(items: LabelItem[], size: LabelSize = "50x25") {
  const { jsPDF } = await import("jspdf");
  const [w, h] = size.split("x").map(Number) as [number, number];
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const cols = Math.floor(190 / (w + 4));
  const rows = Math.floor(277 / (h + 4));
  let n = 0;
  for (const item of items) {
    if (!item.barcode) continue;
    const img = barcodePng(item.barcode);
    for (let k = 0; k < item.copies; k++) {
      if (n > 0 && n % (cols * rows) === 0) doc.addPage();
      const i = n % (cols * rows);
      const x = 10 + (i % cols) * (w + 4);
      const y = 10 + Math.floor(i / cols) * (h + 4);
      doc.setDrawColor(210);
      doc.roundedRect(x, y, w, h, 1.5, 1.5);
      doc.setFontSize(h < 30 ? 7 : 9);
      doc.text(item.name.slice(0, 34), x + w / 2, y + 4, { align: "center" });
      doc.addImage(img, "PNG", x + 3, y + 6, w - 6, h * 0.45);
      doc.text(`${item.barcode} · BDT ${formatLakh(item.price)}`, x + w / 2, y + h - 2.5, { align: "center" });
      n++;
    }
  }
  if (!n) throw new Error("Choose at least one product with a barcode.");
  doc.save(`barcode-labels-${new Date().toISOString().slice(0, 10)}.pdf`);
  return n;
}
