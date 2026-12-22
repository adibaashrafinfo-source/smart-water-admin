import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api";
import { formatDate } from "@/lib/rules/money";

type Result = Awaited<ReturnType<typeof api.forecast.reorder>>;
const RISK: Record<string, string> = { "Out of stock": "b-red", High: "b-red", Medium: "b-warn", Low: "b-ok" };

/** Stockout risk and reorder quantity for one product in one warehouse, from the stock ledger and purchase history. */
export function ReorderForecast() {
  const { data } = useQuery({ queryKey: ["inventory", "forecast", "options"], queryFn: () => api.forecast.options() });
  const [product, setProduct] = useState("");
  const [wh, setWh] = useState("wh-dhk");
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Result | null>(null);
  async function run() {
    if (!product) { toast.error("Choose a product."); return; }
    setBusy(true);
    try { setR(await api.forecast.reorder({ product_id: product, warehouse_id: wh })); } catch (e) { toast.error(e instanceof Error ? e.message : "Forecast failed."); } finally { setBusy(false); }
  }
  const out = r?.stockout_in_days != null ? formatDate(new Date(Date.now() + r.stockout_in_days * 86400000)) : null;
  return (
    <section className="card" aria-label="Reorder forecast">
      <div className="ch"><h3>Reorder forecast</h3><span className="muted">Last 60 days</span></div>
      <div className="stack" style={{ gap: 10 }}>
        <label className="fld"><span>Product</span>
          <select className="in" value={product} onChange={(e) => { setProduct(e.target.value); setR(null); }} aria-label="Forecast product">
            <option value="">Choose a product…</option>
            {data?.products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.sku}</option>)}
          </select>
        </label>
        <label className="fld"><span>Warehouse</span>
          <select className="in" value={wh} onChange={(e) => { setWh(e.target.value); setR(null); }} aria-label="Forecast warehouse">
            {data?.warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        <button className="btn nv" type="button" onClick={run} disabled={busy}>{busy ? "Working…" : "Forecast stockout risk"}</button>
        {r && (
          <div className="stack" style={{ gap: 10 }}>
            <div className="row" style={{ justifyContent: "space-between" }}><b>{r.product.name}</b><span className={`b ${RISK[r.risk]}`}>{r.risk} risk</span></div>
            <div className="kv">
              <div><small>Order now</small><b>{r.recommended_qty} {r.product.unit.toLowerCase()}</b></div>
              <div><small>Runs out</small><b>{r.stockout_in_days == null ? "No recent sales" : r.stockout_in_days === 0 ? "Now" : `in ${r.stockout_in_days} days`}</b></div>
              <div><small>On hand · coming</small><b>{r.on_hand} · {r.incoming}</b></div>
              <div><small>Sells per day</small><b>{r.avg_daily}</b></div>
            </div>
            <small className="muted">
              {r.sold} sold in {r.window_days} days ({r.sale_moves} sales). Supplier delivery takes about {r.lead_time_days} days ({r.lead_source}). Reorder point {r.reorder_point} incl. safety stock {r.safety_stock}.{out ? ` Expected stockout ${out}.` : ""}
            </small>
          </div>
        )}
      </div>
    </section>
  );
}
