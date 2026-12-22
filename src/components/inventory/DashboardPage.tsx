import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ShoppingCart, TrendingUp, Box, AlertTriangle } from "lucide-react";
import { api } from "@/api";
import { useAuth } from "@/hooks/useAuth";
import { canAccessPath } from "@/lib/rules/roles";
import { formatLakh } from "@/lib/rules/money";
import { shortLakh } from "@/lib/rules/stock";
import { Benefit } from "./ProductsPage";
import { Bars, payPill, lakh1 } from "./shared";

export const dashboardOptions = { queryKey: ["inventory", "dashboard"], queryFn: () => api.inventory.dashboard() };

export function DashboardPage() {
  const { data: d } = useSuspenseQuery(dashboardOptions);
  const { roles, access } = useAuth();
  const canPo = canAccessPath(roles, "/admin/inventory/purchases", access);
  const canPos = canAccessPath(roles, "/admin/inventory/pos", access);
  const canStock = canAccessPath(roles, "/admin/inventory/stock", access);
  const canSales = canAccessPath(roles, "/admin/inventory/sales", access);
  const cost = "stock_cost" in d ? d : undefined;
  const max = Math.max(1, ...d.series.flatMap((s) => [s.sales, s.purchases]));
  const sum7 = d.series.reduce((a, s) => ({ s: a.s + s.sales, p: a.p + s.purchases }), { s: 0, p: 0 });
  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">01 · Inventory Dashboard</div>
          <h1>Business at a glance</h1>
          <p>Sales, stock value, profit and alerts for both warehouses, updated with every sale and purchase.</p>
        </div>
        <div className="acts">{canPo && <Link className="btn" to="/admin/inventory/purchases">+ New purchase</Link>}{canPos && <Link className="btn pri" to="/admin/inventory/pos">Open POS</Link>}</div>
      </div>

      <section className="g4">
        <div className="card kpi"><div className="l">Today's sales<span className="ico t-red"><ShoppingCart className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {formatLakh(d.today.total)}</div><div className="d">{d.today.count} invoices · {d.today.pos} on POS</div></div>
        {cost ? (
          <>
            <div className="card kpi"><div className="l">Gross profit, 30 days<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(cost.profit_30)}</div><div className="d">{cost.margin_30}% margin on sales of {shortLakh(d.sales_30)}</div></div>
            <div className="card kpi"><div className="l">Stock value at purchase price<span className="ico t-navy"><Box className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(cost.stock_cost)}</div><div className="d">Worth {shortLakh(cost.stock_retail)} at sale price</div></div>
          </>
        ) : (
          <div className="card kpi"><div className="l">Sales, 30 days<span className="ico t-ok"><TrendingUp className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(d.sales_30)}</div><div className="d">Before VAT</div></div>
        )}
        <div className="card kpi"><div className="l">Low stock items<span className="ico t-warn"><AlertTriangle className="i" /></span></div><div className="v">{d.low_count}</div><div className="d">{d.run_out_week} will run out this week</div></div>
      </section>

      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Sales and purchases, last 7 days</h3><span className="b b-gray">BDT lakh</span></div>
          <div className="vb" role="img" aria-label="Sales and purchases by day">
            {d.series.map((s) => (
              <div className="c" key={s.label} title={`${s.label}: sales ${lakh1(s.sales)} L, purchases ${lakh1(s.purchases)} L`}>
                <div className="pair"><i className="s" style={{ height: `${Math.max(1, (s.sales / max) * 100)}%` }} /><i style={{ height: `${Math.max(1, (s.purchases / max) * 100)}%` }} /></div><span>{s.label}</span>
              </div>
            ))}
          </div>
          <div className="key" style={{ marginTop: 14 }}><span><i style={{ background: "var(--red)" }} />Sales {shortLakh(sum7.s)}</span><span><i style={{ background: "var(--navy)" }} />Purchases {shortLakh(sum7.p)}</span></div>
        </div>
        <div className="stack narrow">
          {cost && (
            <div className="card">
              <div className="ch"><h3>Stock value by warehouse</h3><span className="b b-gray">At purchase price</span></div>
              <Bars rows={cost.by_warehouse} fmt={(n) => `${lakh1(n)} L`} />
            </div>
          )}
          <div className="card">
            <div className="ch"><h3>Money to collect and pay</h3></div>
            <ul className="rows">
              <li><div className="g"><b>Customers owe you</b><small>{d.receivable.count} invoices open</small></div><b>BDT {shortLakh(d.receivable.amount)}</b></li>
              <li><div className="g"><b>You owe suppliers</b><small>{d.payable.count} bills open</small></div><b>BDT {shortLakh(d.payable.amount)}</b></li>
            </ul>
          </div>
        </div>
      </section>

      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Low stock: reorder soon</h3>{canStock && <Link className="lnk" to="/admin/inventory/stock">View all {d.low_count}</Link>}</div>
          <div className="scroll">
            <table className="tbl low">
              <thead><tr><th>Product</th>{d.warehouses.map((w) => <th key={w.id} className="num wh">{w.name}</th>)}<th className="num">Total</th><th className="num">Reorder at</th>{canPo && <th className="stick">Action</th>}</tr></thead>
              <tbody>
                {d.low.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.name}</b><div className="muted">{r.sku}</div></td>
                    {d.warehouses.map((w) => <td key={w.id} className="num wh">{r.by[w.id] ?? 0}</td>)}
                    <td className="num"><span className={`b ${r.total <= r.reorder / 2 ? "b-red" : "b-warn"}`}>{r.total}</span></td>
                    <td className="num">{r.reorder}</td>
                    {canPo && <td className="stick"><Link className="lnk" to="/admin/inventory/purchases" search={{ reorder: r.id, qty: r.suggest, supplier: r.supplier_id }}>Create PO</Link></td>}
                  </tr>
                ))}
                {!d.low.length && <tr><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 24 }}>Every item is above its reorder level.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card narrow">
          <div className="ch"><h3>Recent invoices</h3>{canSales && <Link className="lnk" to="/admin/inventory/sales">All sales</Link>}</div>
          <ul className="rows">
            {d.recent.map((i) => (
              <li key={i.id}><div className="g"><Link to="/admin/inventory/invoices/$id" params={{ id: i.id }}><b>{i.number}</b></Link><small>{i.customer} · BDT {formatLakh(i.total)}</small></div>{payPill(i.status)}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="g2">
        <div className="card">
          <div className="ch"><h3>Top selling, 30 days</h3><span className="b b-gray">BDT lakh</span></div>
          <Bars rows={d.top_selling.map((t) => ({ name: t.name, value: t.sales }))} red />
        </div>
        {cost && (
          <div className="card">
            <div className="ch"><h3>Stock value by category</h3><span className="b b-gray">BDT lakh, purchase price</span></div>
            <Bars rows={cost.by_category} />
          </div>
        )}
      </section>

      <Benefit title="See cash, stock and profit without asking anyone" items={[["Daily control", "Today's sales and collections on the first screen."], ["Money tied in stock", "Stock value at cost and at sale price, by warehouse."], ["Reorder before stock-out", "One click from a low-stock alert to a purchase order."], ["Cash flow clarity", "What customers owe and what you owe suppliers."]]} />
    </>
  );
}
