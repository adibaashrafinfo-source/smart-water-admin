import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Box, TrendingUp, TriangleAlert, Ban, Check } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import type { ProductRow, BulkPriceRow } from "@/api/mock/inventory-model";
import { formatLakh } from "@/lib/rules/money";
import { isLowMargin } from "@/lib/rules/pricing";
import { SideDrawer } from "@/components/admin/overlays";
import { ImportDrawer } from "./ImportDrawer";
import { BarcodeDrawer } from "./BarcodeDrawer";

export const productsMetaOptions = { queryKey: ["inventory", "products-meta"], queryFn: () => api.products.meta() };
export const productsListOptions = { queryKey: ["inventory", "products"], queryFn: () => api.products.list() };

const TABS = ["All", "Membranes", "Cartridges", "Media, resin", "Chemicals", "Pumps, parts", "Pool", "Low stock"];

export function statusPill(status: string) {
  if (status === "Healthy") return <span className="b b-ok">In stock</span>;
  if (status === "Low") return <span className="b b-warn">Low</span>;
  if (status === "Reorder now") return <span className="b b-red">Low</span>;
  return <span className="b b-red">Out of stock</span>;
}

/** Amber when any price list for the product is below 15%. */
function lowestMargin(p: ProductRow) {
  return p.margins ? Math.min(...Object.values(p.margins)) : undefined;
}

export function Benefit({ title, items }: { title: string; items: Array<[string, string]> }) {
  return (
    <section className="ben">
      <div className="t">What this screen gives your business</div>
      <h2>{title}</h2>
      <ul>
        {items.map(([b, s]) => (
          <li key={b}><span className="ck"><Check className="i" /></span><div><b>{b}</b><span>{s}</span></div></li>
        ))}
      </ul>
    </section>
  );
}

export function ProductsPage() {
  const { data: meta } = useSuspenseQuery(productsMetaOptions);
  const { data: rows } = useSuspenseQuery(productsListOptions);
  const navigate = useNavigate();
  const [tab, setTab] = useState("All");
  const [importOpen, setImportOpen] = useState(false);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const cost = meta.can_see_cost;

  const list = useMemo(() => rows.filter((p) => tab === "All" || (tab === "Low stock" ? p.status !== "Healthy" : p.category === tab)), [rows, tab]);
  const kpi = useMemo(() => {
    const m = rows.filter((r) => r.margin !== undefined && r.sale_price > 0);
    const avg = m.length ? m.reduce((a, r) => a + (r.margin ?? 0), 0) / m.length : 0;
    const below = rows.filter((r) => { const lm = lowestMargin(r); return lm !== undefined && isLowMargin(lm); }).length;
    return { active: rows.length, brands: new Set(rows.map((r) => r.brand_id)).size, cats: new Set(rows.map((r) => r.category_id)).size, avg, below, out: rows.filter((r) => r.stock_total <= 0).length };
  }, [rows]);
  const watch = useMemo(() => {
    const out: { label: string; sale: number; cost: number; m: number }[] = [];
    for (const r of rows) for (const pl of meta.price_lists) {
      const m = r.margins?.[pl.code];
      if (m !== undefined && isLowMargin(m)) out.push({ label: `${r.name}, ${pl.name.toLowerCase()}`, sale: r.prices[pl.code] ?? 0, cost: r.purchase_price ?? 0, m });
    }
    return out.sort((a, b) => a.m - b.m).slice(0, 6);
  }, [rows, meta.price_lists]);

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">04 · Products and Prices</div>
          <h1>Product catalogue</h1>
          <p>Every item with its {cost ? "purchase price, " : ""}sale price{cost ? " and margin" : ""}. Import from Excel, print barcode labels, update prices in bulk.</p>
        </div>
        <div className="acts">
          {meta.can_write && <button className="btn" type="button" onClick={() => setImportOpen(true)}>Import Excel</button>}
          <button className="btn" type="button" onClick={() => setBarcodeOpen(true)}>Print barcodes</button>
          {meta.can_write && <Link className="btn pri" to="/admin/inventory/products/new">+ Add product</Link>}
        </div>
      </div>

      <section className="g4">
        <div className="card kpi"><div className="l">Active products<span className="ico t-navy"><Box className="i" /></span></div><div className="v">{formatLakh(kpi.active)}</div><div className="d">From {kpi.brands} brands, {kpi.cats} categories</div></div>
        {cost && <div className="card kpi"><div className="l">Average margin<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v">{kpi.avg.toFixed(1)}%</div><div className="d">On retail price list</div></div>}
        {cost && <div className="card kpi"><div className="l">Below 15% margin<span className="ico t-warn"><TriangleAlert className="i" /></span></div><div className="v">{kpi.below}</div><div className="d">Check the price</div></div>}
        <div className="card kpi"><div className="l">Out of stock<span className="ico t-red"><Ban className="i" /></span></div><div className="v">{kpi.out}</div><div className="d">Active items with zero stock</div></div>
      </section>

      <div className="tabs" role="tablist">
        {TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>

      <section className="card">
        <div className="ch"><h3>Products</h3><span className="muted">Prices in BDT · {list.length} items</span></div>
        <div className="scroll">
          <table className="tbl tight" style={{ minWidth: 760 }}>
            <thead><tr><th>Product</th><th>Category</th>{cost && <th className="num">Purchase price</th>}<th className="num">Sale price</th>{cost && <th className="num">Margin</th>}<th className="num">Stock</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((p) => {
                const lm = lowestMargin(p);
                return (
                  <tr key={p.id} style={{ cursor: "pointer" }} onClick={() => navigate({ to: "/admin/inventory/products/$id", params: { id: p.id } })}>
                    <td><b>{p.name}</b><div className="muted">{p.sku} · {p.brand}</div></td>
                    <td>{p.category}</td>
                    {cost && <td className="num">{formatLakh(p.purchase_price ?? 0)}</td>}
                    <td className="num">{formatLakh(p.sale_price)}</td>
                    {cost && <td className="num"><span className={`b ${lm !== undefined && isLowMargin(lm) ? "b-warn" : "b-ok"}`} title={lm !== undefined && isLowMargin(lm) ? "A dealer or project price is below 15% margin" : undefined}>{(p.margin ?? 0).toFixed(1)}%</span></td>}
                    <td className="num">{p.stock_total}</td>
                    <td>{statusPill(p.status)}</td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 28 }}>No products in this tab.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="g3">
        <div className="card">
          <div className="ch"><h3>Price lists</h3><Link className="lnk" to="/admin/inventory/settings">Manage</Link></div>
          <ul className="rows">
            {meta.price_lists.map((pl) => <li key={pl.code}><div className="g"><b>{pl.name}</b><small>{pl.description}</small></div><span className={`b ${pl.is_default ? "b-ok" : "b-gray"}`}>{pl.badge}</span></li>)}
          </ul>
        </div>
        {cost && (
          <div className="card">
            <div className="ch"><h3>Margin watch</h3></div>
            <ul className="rows">
              {watch.map((w) => <li key={w.label}><div className="g"><b>{w.label}</b><small>Sale {formatLakh(w.sale)} · cost {formatLakh(w.cost)}</small></div><span className="b b-warn">{w.m.toFixed(1)}%</span></li>)}
              {!watch.length && <li className="muted">Every price is above 15% margin.</li>}
            </ul>
          </div>
        )}
        {meta.can_write && <BulkPrice categories={meta.categories} priceLists={meta.price_lists} showMargin={cost} />}
      </section>

      <Benefit title="One clean catalogue with honest margins" items={[["Cost and price together", "Purchase price, sale price and margin on one line."], ["Three price lists", "Retail, dealer and project prices for the same item."], ["Quick price changes", "Update a whole category when supplier rates move."], ["Easy start", "Import the existing product list from Excel."]]} />

      {importOpen && <ImportDrawer open={importOpen} onOpenChange={setImportOpen} />}
      {barcodeOpen && <BarcodeDrawer open={barcodeOpen} onOpenChange={setBarcodeOpen} rows={rows} />}
    </>
  );
}

function BulkPrice({ categories, priceLists, showMargin }: { categories: { id: string; name: string }[]; priceLists: { code: string; name: string }[]; showMargin: boolean }) {
  const client = useQueryClient();
  const [cat, setCat] = useState(categories.find((c) => c.name === "Chemicals")?.id ?? categories[0]?.id ?? "");
  const [list, setList] = useState("retail");
  const [mode, setMode] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("5");
  const [preview, setPreview] = useState<BulkPriceRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const input = { category_id: cat, price_list: list, mode, value: Number(value) };
  async function run(apply: boolean) {
    setBusy(true);
    try {
      const rows = await api.products.bulkPrice({ ...input, apply });
      if (apply) {
        toast.success(`${rows.length} prices updated`);
        setPreview(null);
        await client.invalidateQueries({ queryKey: ["inventory"] });
      } else setPreview(rows);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update prices.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card">
      <div className="ch"><h3>Bulk price update</h3></div>
      <div className="stack" style={{ gap: 12 }}>
        <div className="fld"><label htmlFor="bp1">Category</label><select className="in" id="bp1" value={cat} onChange={(e) => setCat(e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="fld"><label htmlFor="bp3">Price list</label><select className="in" id="bp3" value={list} onChange={(e) => setList(e.target.value)}>{priceLists.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></div>
        <div className="fld"><label htmlFor="bp2">Raise sale price by</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input className="in" id="bp2" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
            <select className="in" aria-label="Unit" style={{ maxWidth: 90 }} value={mode} onChange={(e) => setMode(e.target.value as "percent" | "amount")}><option value="percent">%</option><option value="amount">BDT</option></select>
          </div>
        </div>
        <button className="btn nv" type="button" disabled={busy} onClick={() => run(false)}>Preview changes</button>
      </div>
      <SideDrawer open={!!preview} onOpenChange={(o) => !o && setPreview(null)} title="Preview price changes" description={`${preview?.length ?? 0} products · ${mode === "percent" ? `${value}%` : `BDT ${value}`}`}
        footer={<><button className="btn" type="button" onClick={() => setPreview(null)}>Cancel</button><button className="btn pri" type="button" disabled={busy || !preview?.length} onClick={() => run(true)}>Apply {preview?.length ?? 0} changes</button></>}>
        <table className="tbl tight">
          <thead><tr><th>Product</th><th className="num">Old</th><th className="num">New</th>{showMargin && <th className="num">New margin</th>}</tr></thead>
          <tbody>{preview?.map((r) => <tr key={r.id}><td><b>{r.name}</b><div className="muted">{r.sku}</div></td><td className="num">{formatLakh(r.old)}</td><td className="num"><b>{formatLakh(r.next)}</b></td>{showMargin && <td className="num"><span className={`b ${isLowMargin(r.margin ?? 0) ? "b-warn" : "b-ok"}`}>{(r.margin ?? 0).toFixed(1)}%</span></td>}</tr>)}</tbody>
        </table>
      </SideDrawer>
    </div>
  );
}
