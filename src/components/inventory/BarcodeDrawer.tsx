import { useState } from "react";
import { toast } from "sonner";
import type { ProductRow } from "@/api/mock/inventory-model";
import { SideDrawer } from "@/components/admin/overlays";
import { labelsPdf, type LabelSize } from "./barcode";

export function BarcodeDrawer({ open, onOpenChange, rows }: { open: boolean; onOpenChange: (o: boolean) => void; rows: ProductRow[] }) {
  const [copies, setCopies] = useState<Record<string, number>>({});
  const [size, setSize] = useState<LabelSize>("50x25");
  const [q, setQ] = useState("");
  const list = rows.filter((r) => r.barcode && `${r.name} ${r.sku}`.toLowerCase().includes(q.toLowerCase()));
  const total = Object.values(copies).reduce((a, b) => a + b, 0);
  async function print() {
    try {
      const n = await labelsPdf(rows.filter((r) => copies[r.id]).map((r) => ({ name: r.name, barcode: r.barcode!, price: r.sale_price, copies: copies[r.id]! })), size);
      toast.success(`${n} labels ready`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create labels.");
    }
  }
  return (
    <SideDrawer open={open} onOpenChange={onOpenChange} title="Print barcodes" description="Code128 labels with name and retail price, as a PDF."
      footer={<button className="btn pri" type="button" disabled={!total} onClick={print}>Download PDF ({total} labels)</button>}>
      <div className="stack" style={{ gap: 12 }}>
        <div className="frm">
          <div className="fld"><label htmlFor="bc-size">Label size</label><select id="bc-size" className="in" value={size} onChange={(e) => setSize(e.target.value as LabelSize)}><option value="50x25">50 × 25 mm</option><option value="38x25">38 × 25 mm</option><option value="70x35">70 × 35 mm</option></select></div>
          <div className="fld"><label htmlFor="bc-q">Find product</label><input id="bc-q" className="in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or SKU" /></div>
        </div>
        <table className="tbl tight">
          <thead><tr><th>Product</th><th className="num">Copies</th></tr></thead>
          <tbody>{list.map((r) => <tr key={r.id}><td><b>{r.name}</b><div className="muted">{r.barcode}</div></td><td className="num"><input className="in" type="number" min={0} aria-label={`Copies of ${r.name}`} style={{ maxWidth: 80, textAlign: "right" }} value={copies[r.id] ?? 0} onChange={(e) => setCopies({ ...copies, [r.id]: Math.max(0, Number(e.target.value) || 0) })} /></td></tr>)}</tbody>
        </table>
      </div>
    </SideDrawer>
  );
}
