import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api";
import type { ImportRow } from "@/lib/rules/pricing";
import { SideDrawer } from "@/components/admin/overlays";

const FIELDS: Array<[keyof ImportRow, string, boolean]> = [
  ["sku", "SKU", true], ["name", "Name", true], ["category", "Category", false], ["brand", "Brand", false], ["unit", "Unit", false],
  ["purchase_price", "Purchase price", false], ["retail", "Retail price", true], ["dealer", "Dealer price", false], ["project", "Project price", false],
  ["opening_dhaka", "Opening stock Dhaka", false], ["opening_chattogram", "Opening stock Chattogram", false], ["reorder_level", "Reorder level", false],
];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

type Checked = { index: number; row: ImportRow; errors: string[] };

export function ImportDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const client = useQueryClient();
  const [headers, setHeaders] = useState<string[]>([]);
  const [raw, setRaw] = useState<Record<string, unknown>[]>([]);
  const [map, setMap] = useState<Partial<Record<keyof ImportRow, string>>>({});
  const [checked, setChecked] = useState<Checked[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function template() {
    const XLSX = await import("xlsx");
    const ws = XLSX.utils.aoa_to_sheet([FIELDS.map((f) => f[1]), ["NEW-SKU-1", "Sample product", "Chemicals", "Local", "Bag", 1000, 1400, 1300, 1250, 10, 5, 4]]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Products");
    XLSX.writeFile(wb, "uh-products-template.xlsx");
  }
  async function readFile(file: File) {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(await file.arrayBuffer());
      const sheet = wb.Sheets[wb.SheetNames[0]!]!;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const hs = Object.keys(rows[0] ?? {});
      if (!rows.length) throw new Error("The file has no rows.");
      setHeaders(hs);
      setRaw(rows.slice(0, 2000));
      setMap(Object.fromEntries(FIELDS.map(([k, label]) => [k, hs.find((h) => norm(h) === norm(label) || norm(h) === norm(k))]).filter(([, v]) => v)) as typeof map);
      setChecked(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read the file.");
    }
  }
  const mapped = (): ImportRow[] => raw.map((r) => Object.fromEntries(FIELDS.map(([k]) => [k, map[k] ? String(r[map[k]!] ?? "").trim() : undefined])) as ImportRow);
  async function run(apply: boolean) {
    setBusy(true);
    try {
      const res = await api.products.importRows({ rows: mapped(), apply });
      if (apply) {
        toast.success(`${res.imported} products imported`);
        await client.invalidateQueries({ queryKey: ["inventory"] });
        onOpenChange(false);
      } else setChecked(res.checked);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }
  const valid = checked?.filter((c) => !c.errors.length).length ?? 0;

  return (
    <SideDrawer open={open} onOpenChange={onOpenChange} title="Import products" description="Excel (.xlsx) or CSV. Map your columns, check the preview, then import."
      footer={<><button className="btn" type="button" onClick={template}>Download template</button>{checked ? <button className="btn pri" type="button" disabled={busy || !valid} onClick={() => run(true)}>Import {valid} valid rows</button> : <button className="btn nv" type="button" disabled={busy || !raw.length} onClick={() => run(false)}>Check rows</button>}</>}>
      <div className="stack" style={{ gap: 14 }}>
        <div className="fld"><label htmlFor="imp-file">File</label><input id="imp-file" className="in" type="file" accept=".xlsx,.xls,.csv" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} /></div>
        {headers.length > 0 && (
          <>
            <div className="sec">Column mapping · {raw.length} rows</div>
            <div className="frm">
              {FIELDS.map(([k, label, req]) => (
                <div className="fld" key={k}><label htmlFor={`map-${k}`}>{label}{req ? " *" : ""}</label>
                  <select id={`map-${k}`} className="in" value={map[k] ?? ""} onChange={(e) => { setMap({ ...map, [k]: e.target.value || undefined }); setChecked(null); }}>
                    <option value="">Not in file</option>{headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </>
        )}
        {checked && (
          <>
            <div className="sec">Validation preview · {valid} valid, {checked.length - valid} with errors</div>
            <table className="tbl tight">
              <thead><tr><th>#</th><th>SKU</th><th>Name</th><th className="num">Retail</th><th>Check</th></tr></thead>
              <tbody>{checked.slice(0, 200).map((c) => <tr key={c.index}><td>{c.index}</td><td>{c.row.sku}</td><td>{c.row.name}</td><td className="num">{c.row.retail}</td><td>{c.errors.length ? <span className="b b-red" title={c.errors.join(", ")}>{c.errors[0]}</span> : <span className="b b-ok">OK</span>}</td></tr>)}</tbody>
            </table>
          </>
        )}
      </div>
    </SideDrawer>
  );
}
