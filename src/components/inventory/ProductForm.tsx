import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon, FileText } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import type { ProductDetail, ProductInput } from "@/api/mock/inventory-model";
import type { AppRole } from "@/api/types";
import { formatLakh } from "@/lib/rules/money";
import { marginPct, profitPerUnit, landedPurchasePrice, isLowMargin, suggestSku } from "@/lib/rules/pricing";
import { productsMetaOptions, Benefit } from "./ProductsPage";
import { renderBarcodeSvg, labelsPdf } from "./barcode";

const UNITS = ["Piece", "Bag", "Kg", "Litre", "Set", "Can"];
const toNum = (s: string) => Number(s.replace(/,/g, "")) || 0;
const fmt = (n: number | undefined) => (n ? formatLakh(n) : "");

interface FormState {
  name: string; sku: string; skuTouched: boolean; category_id: string; brand_id: string; unit: string; barcode: string;
  tracking: ProductInput["tracking"]; supplier_id: string; description: string;
  supplier_price: string; landed_addon: string; prices: Record<string, string>; vat_rate: string; min_price: string;
  opening: Record<string, string>; reorder_level: string; max_stock: string; shelf_location: string;
  show_on_website: boolean; website_title: string; website_text: string; website_category: string;
  image?: ProductInput["image"]; datasheet?: ProductInput["datasheet"];
}

function initial(meta: { categories: { id: string }[]; brands: { id: string; name: string }[] }, p?: ProductDetail): FormState {
  return {
    name: p?.name ?? "", sku: p?.sku ?? "", skuTouched: !!p, category_id: p?.category_id ?? meta.categories[0]?.id ?? "", brand_id: p?.brand_id ?? meta.brands.find((b) => b.name === "Local")?.id ?? "",
    unit: p?.unit ?? "Piece", barcode: p?.barcode ?? "", tracking: p?.tracking ?? "none", supplier_id: p?.supplier_id ?? "", description: p?.description ?? "",
    supplier_price: fmt(p?.supplier_price), landed_addon: fmt(p?.landed_addon), prices: Object.fromEntries(Object.entries(p?.prices ?? {}).map(([k, v]) => [k, fmt(v)])),
    vat_rate: String(p?.vat_rate ?? 15), min_price: fmt(p?.min_price), opening: {}, reorder_level: String(p?.reorder_level ?? ""), max_stock: String(p?.max_stock ?? ""),
    shelf_location: p?.shelf_location ?? "", show_on_website: p?.show_on_website ?? false, website_title: p?.website_title ?? "", website_text: p?.website_text ?? "",
    website_category: p?.website_category ?? "", image: p?.image, datasheet: p?.datasheet,
  };
}

export function ProductForm({ id }: { id?: string }) {
  const { data: meta } = useSuspenseQuery(productsMetaOptions);
  // A new product has no record. React Query refuses `undefined` as data, so "nothing" is null.
  const { data: loaded } = useSuspenseQuery({ queryKey: ["inventory", "product", id ?? "new"], queryFn: () => (id ? api.products.get({ id }) : Promise.resolve(null)) });
  const product = loaded ?? undefined;
  const [more, setMore] = useState(!!id);
  const { data: webCats } = useQuery({ queryKey: ["catalog", "categories"], queryFn: () => api.catalog.categories() });
  const { data: access, refetch: refetchAccess } = useQuery({ queryKey: ["inventory", "cost-access"], queryFn: () => api.products.costAccess() });
  const client = useQueryClient();
  const navigate = useNavigate();
  const [f, setF] = useState<FormState>(() => initial(meta, product));
  const [busy, setBusy] = useState(false);
  const [imgUrl, setImgUrl] = useState<string>();
  const svg = useRef<SVGSVGElement>(null);
  const cost = meta.can_see_cost;
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const readOnly = !meta.can_write;

  useEffect(() => { if (svg.current) renderBarcodeSvg(svg.current, f.barcode); }, [f.barcode]);
  useEffect(() => { let on = true; if (f.image?.url) void api.media.resolve({ url: f.image.url }).then((u) => on && setImgUrl(u ?? undefined)); else setImgUrl(undefined); return () => { on = false; }; }, [f.image?.url]);

  const purchase = landedPurchasePrice(toNum(f.supplier_price), toNum(f.landed_addon));
  const retail = toNum(f.prices["retail"] ?? "");
  const stockNow = product ? product.stock_total : Object.values(f.opening).reduce((a, v) => a + toNum(v), 0);

  function input(): ProductInput {
    return {
      name: f.name, sku: f.sku, category_id: f.category_id, brand_id: f.brand_id, unit: f.unit, barcode: f.barcode, tracking: f.tracking, supplier_id: f.supplier_id, description: f.description,
      ...(cost ? { supplier_price: toNum(f.supplier_price), landed_addon: toNum(f.landed_addon) } : {}),
      prices: Object.fromEntries(meta.price_lists.map((pl) => [pl.code, toNum(f.prices[pl.code] ?? "")])), vat_rate: Number(f.vat_rate), min_price: toNum(f.min_price),
      opening: Object.fromEntries(Object.entries(f.opening).map(([k, v]) => [k, toNum(v)])), reorder_level: toNum(f.reorder_level), max_stock: toNum(f.max_stock), shelf_location: f.shelf_location,
      show_on_website: f.show_on_website, website_title: f.website_title, website_text: f.website_text, website_category: f.website_category, image: f.image, datasheet: f.datasheet,
    };
  }
  async function save(another: boolean) {
    setBusy(true);
    try {
      const saved = id ? await api.products.update({ id, data: input() }) : await api.products.create(input());
      await client.invalidateQueries({ queryKey: ["inventory"] });
      await client.invalidateQueries({ queryKey: ["catalog"] });
      toast.success(`${saved.name} saved`);
      if (another) { setF(initial(meta)); window.scrollTo(0, 0); }
      else navigate({ to: "/admin/inventory/products" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the product.");
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File, bucket: "product-images" | "documents") {
    try {
      const m = await api.media.upload(file, { bucket });
      if (bucket === "product-images") set("image", { url: m.url, alt: f.name || file.name, media_id: m.id });
      else set("datasheet", { url: m.url, filename: m.filename ?? file.name });
      toast.success("File uploaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    }
  }
  async function toggleAccess(role: AppRole, visible: boolean) {
    try { await api.products.setCostAccess({ role, visible }); await refetchAccess(); toast.success("Access updated"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Could not update."); }
  }
  async function printLabel() {
    try { await labelsPdf([{ name: f.name || "Product", barcode: f.barcode, price: retail, copies: 1 }]); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Add a barcode first."); }
  }

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">{id ? "05 · Edit Product" : "05 · Add Product"}</div>
          <h1>{id ? product?.name : "New product"}</h1>
          <p>Set the purchase price and every sale price once. The margin is calculated for you as you type.</p>
        </div>
        <div className="acts">
          <Link className="btn" to="/admin/inventory/products">Cancel</Link>
          {!readOnly && !id && <button className="btn" type="button" disabled={busy} onClick={() => save(true)}>Save and add another</button>}
          {!readOnly && <button className="btn pri" type="button" disabled={busy} onClick={() => save(false)}>Save product</button>}
        </div>
      </div>

      <div className="row" style={{ margin: "0 0 14px", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn" type="button" onClick={() => setMore((m) => !m)}>{more ? "Show the simple form" : "Show more options"}</button>
        <span className="muted">{more ? "All options are shown (barcode, tracking, supplier, VAT, price limit, reorder level, website, datasheet…)." : "Simple form: name, category, price, stock and photo. Everything else has a good default."}</span>
      </div>
      <fieldset disabled={readOnly} className={more ? "show-adv" : "hide-adv"} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <section className="split">
        <div className="stack wide">
          <div className="card">
            <div className="ch"><h3>Basic information</h3></div>
            <div className="frm">
              <div className="fld"><label htmlFor="f1">Product name</label><input className="in" id="f1" value={f.name} onChange={(e) => setF((s) => ({ ...s, name: e.target.value, sku: s.skuTouched ? s.sku : suggestSku(e.target.value) }))} /></div>
              <div className="fld"><label htmlFor="f2">SKU (auto)</label><input className="in" id="f2" value={f.sku} onChange={(e) => setF((s) => ({ ...s, sku: e.target.value.toUpperCase(), skuTouched: true }))} /></div>
              <div className="fld"><label htmlFor="f3">Category</label><select className="in" id="f3" value={f.category_id} onChange={(e) => set("category_id", e.target.value)}>{meta.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div className="fld"><label htmlFor="f4">Brand</label><select className="in" id="f4" value={f.brand_id} onChange={(e) => set("brand_id", e.target.value)}>{meta.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
              <div className="fld"><label htmlFor="f5">Unit</label><select className="in" id="f5" value={f.unit} onChange={(e) => set("unit", e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select></div>
              <div className="fld adv"><label htmlFor="f6">Barcode</label><input className="in" id="f6" value={f.barcode} onChange={(e) => set("barcode", e.target.value.replace(/[^\x20-\x7e]/g, ""))} /></div>
              <div className="fld adv"><label htmlFor="f7">Tracking</label><select className="in" id="f7" value={f.tracking} onChange={(e) => set("tracking", e.target.value as FormState["tracking"])}><option value="none">None</option><option value="serial">Serial number</option><option value="batch_expiry">Batch and expiry</option></select></div>
              <div className="fld adv"><label htmlFor="f8">Supplier (default)</label><select className="in" id="f8" value={f.supplier_id} onChange={(e) => set("supplier_id", e.target.value)}><option value="">—</option>{meta.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            </div>
            <div className="fld adv" style={{ marginTop: 16 }}><label htmlFor="f9">Short description</label><textarea className="in" id="f9" value={f.description} onChange={(e) => set("description", e.target.value)} /></div>
          </div>

          <div className="card">
            <div className="ch"><h3>{cost ? "Purchase price and sale prices" : "Sale prices"}</h3><span className="b b-teal">BDT</span></div>
            {cost && (
              <>
                <div className="sec">Purchase price</div>
                <div className="frm">
                  <div className="fld"><label htmlFor="p1">Supplier price</label><input className="in" id="p1" inputMode="decimal" value={f.supplier_price} onChange={(e) => set("supplier_price", e.target.value)} onBlur={() => set("supplier_price", fmt(toNum(f.supplier_price)))} /></div>
                  <div className="fld adv"><label htmlFor="p2">Landed cost added (freight, customs, C&amp;F)</label><input className="in" id="p2" inputMode="decimal" value={f.landed_addon} onChange={(e) => set("landed_addon", e.target.value)} onBlur={() => set("landed_addon", fmt(toNum(f.landed_addon)))} /></div>
                  <div className="fld"><label htmlFor="p3">Purchase price (landed)</label><input className="in" id="p3" readOnly value={formatLakh(purchase)} style={{ fontWeight: 700, background: "var(--navy-l)" }} /></div>
                </div>
              </>
            )}
            {cost && <div className="sec" style={{ marginTop: 22 }}>Sale prices</div>}
            <div className="scroll">
              <table className="tbl" style={{ minWidth: 520 }}>
                <thead><tr><th>Price list</th><th className="num">Sale price</th>{cost && <th className="num">Profit per unit</th>}{cost && <th className="num">Margin</th>}</tr></thead>
                <tbody>
                  {meta.price_lists.map((pl) => {
                    const sale = toNum(f.prices[pl.code] ?? "");
                    const m = marginPct(sale, purchase);
                    return (
                      <tr key={pl.code}>
                        <td><b>{pl.name}</b><div className="muted">{pl.description}</div></td>
                        <td className="num"><input className="in" aria-label={`${pl.name} price`} inputMode="decimal" style={{ maxWidth: 130, textAlign: "right", marginLeft: "auto" }} value={f.prices[pl.code] ?? ""} onChange={(e) => set("prices", { ...f.prices, [pl.code]: e.target.value })} onBlur={() => set("prices", { ...f.prices, [pl.code]: fmt(sale) })} /></td>
                        {cost && <td className="num">{formatLakh(profitPerUnit(sale, purchase))}</td>}
                        {cost && <td className="num"><span className={`b ${isLowMargin(m) || m < 20 ? "b-warn" : "b-ok"}`}>{m.toFixed(1)}%</span></td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="frm adv" style={{ marginTop: 18 }}>
              <div className="fld"><label htmlFor="p4">VAT rate</label><select className="in" id="p4" value={f.vat_rate} onChange={(e) => set("vat_rate", e.target.value)}><option value="15">15%</option><option value="5">5%</option><option value="0">Exempt</option></select></div>
              <div className="fld"><label htmlFor="p5">Lowest allowed price (cashier limit)</label><input className="in" id="p5" inputMode="decimal" value={f.min_price} onChange={(e) => set("min_price", e.target.value)} onBlur={() => set("min_price", fmt(toNum(f.min_price)))} /></div>
            </div>
          </div>

          <div className="card">
            <div className="ch"><h3>Stock settings</h3></div>
            <div className="frm">
              {meta.warehouses.map((w) => (
                <div className="fld" key={w.id}><label htmlFor={`o-${w.id}`}>{product ? `Stock now, ${w.name.replace(" warehouse", "")}` : `Opening stock, ${w.name.replace(" warehouse", "")}`}</label>
                  {product ? <input className="in" id={`o-${w.id}`} readOnly value={product.stock[w.id] ?? 0} title="Change stock from Stock & Warehouses" /> : <input className="in" id={`o-${w.id}`} inputMode="numeric" value={f.opening[w.id] ?? ""} onChange={(e) => set("opening", { ...f.opening, [w.id]: e.target.value })} />}
                </div>
              ))}
              <div className="fld adv"><label htmlFor="s3">Reorder level</label><input className="in" id="s3" inputMode="numeric" value={f.reorder_level} onChange={(e) => set("reorder_level", e.target.value)} /></div>
              <div className="fld adv"><label htmlFor="s4">Maximum stock</label><input className="in" id="s4" inputMode="numeric" value={f.max_stock} onChange={(e) => set("max_stock", e.target.value)} /></div>
              <div className="fld adv"><label htmlFor="s5">Shelf location</label><input className="in" id="s5" value={f.shelf_location} onChange={(e) => set("shelf_location", e.target.value)} /></div>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))", gap: 20 }}>
            <label className="upl" style={{ cursor: "pointer" }}>
              {imgUrl ? <img src={imgUrl} alt={f.image?.alt ?? ""} style={{ maxHeight: 90, borderRadius: 8, objectFit: "contain" }} /> : <ImageIcon />}
              <b>Product photo</b><span>{f.image ? "Click to replace" : "Drop an image or click to upload"}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], "product-images")} />
            </label>
            <label className="upl adv" style={{ cursor: "pointer" }}>
              <FileText /><b>Datasheet or manual (PDF)</b><span>{f.datasheet ? f.datasheet.filename : "Attached to quotations and invoices"}</span>
              <input type="file" accept="application/pdf" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0], "documents")} />
            </label>
          </div>

          <div className="card adv">
            <div className="ch"><h3>Website</h3><label className="tg" style={{ margin: 0 }}><input type="checkbox" checked={f.show_on_website} onChange={(e) => set("show_on_website", e.target.checked)} /> Show on website</label></div>
            <p className="muted" style={{ marginTop: 0 }}>When on, the product appears in the public catalogue with no price and a Request a Quote button.</p>
            {f.show_on_website && (
              <div className="frm">
                <div className="fld"><label htmlFor="w1">Website title (optional)</label><input className="in" id="w1" value={f.website_title} placeholder={f.name} onChange={(e) => set("website_title", e.target.value)} /></div>
                <div className="fld"><label htmlFor="w3">Website category</label><select className="in" id="w3" value={f.website_category} onChange={(e) => set("website_category", e.target.value)}><option value="">Choose…</option>{webCats?.map((c) => <option key={c.slug} value={c.slug}>{c.title}</option>)}</select></div>
                <div className="fld" style={{ gridColumn: "1/-1" }}><label htmlFor="w2">Website short text (optional)</label><textarea className="in" id="w2" value={f.website_text} placeholder={f.description} onChange={(e) => set("website_text", e.target.value)} /></div>
              </div>
            )}
          </div>
        </div>

        <div className="stack narrow">
          <div className="card">
            <div className="ch"><h3>Live price summary</h3></div>
            <div className="pcard">
              {cost && <div className="p"><small>Purchase price</small><strong>{formatLakh(purchase)}</strong></div>}
              <div className="s"><small>Retail price</small><strong>{formatLakh(retail)}</strong></div>
              {cost && <div className="m"><small>Margin</small><strong>{marginPct(retail, purchase).toFixed(1)}%</strong></div>}
              {cost && <div className="l"><small>Profit per unit</small><strong>{formatLakh(profitPerUnit(retail, purchase))}</strong></div>}
            </div>
            <div className="eq" style={{ marginTop: 14 }}>
              <div><span>Stock now</span><b className="num">{stockNow} {f.unit === "Piece" ? "pcs" : f.unit.toLowerCase()}</b></div>
              {cost && <div><span>Stock value at cost</span><b className="num">{formatLakh(stockNow * purchase)}</b></div>}
              <div><span>Stock value at retail</span><b className="num">{formatLakh(stockNow * retail)}</b></div>
              {cost && <div className="tt"><span>Profit when sold</span><b className="num">{formatLakh(stockNow * (retail - purchase))}</b></div>}
            </div>
          </div>
          <div className="card adv">
            <div className="ch"><h3>Barcode label</h3><button className="btn sm" type="button" onClick={printLabel}>Print</button></div>
            <div style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14, textAlign: "center" }}>
              <div style={{ fontWeight: 600 }}>{f.name || "Product name"}</div>
              <svg ref={svg} role="img" aria-label={`Barcode ${f.barcode}`} style={{ width: "100%", height: 54, margin: "10px 0" }} preserveAspectRatio="none" />
              <div className="muted">{f.barcode || "No barcode"} · BDT {formatLakh(retail)}</div>
            </div>
          </div>
          {cost && <div className="card adv">
            <div className="ch"><h3>Who can see the purchase price?</h3></div>
            <label className="tg"><input type="checkbox" checked disabled /> Admin and accounts</label>
            <label className="tg"><input type="checkbox" checked={!!access?.["store_manager"]} disabled={!meta.is_admin} onChange={(e) => toggleAccess("store_manager", e.target.checked)} /> Store manager</label>
            <label className="tg"><input type="checkbox" checked={false} disabled /> Cashier</label>
            <div className="muted">Cashiers only see the sale price on POS.</div>
          </div>}
        </div>
      </section>
      </fieldset>

      <Benefit title="Price every item correctly from day one" items={[["True purchase price", "Freight and duty included, so profit is never overstated."], ["Margin while you type", "See profit on retail, dealer and project prices instantly."], ["Price floor", "Staff cannot sell below the lowest allowed price."], ["Cost stays private", "Only chosen roles can view the purchase price."]]} />
    </>
  );
}
