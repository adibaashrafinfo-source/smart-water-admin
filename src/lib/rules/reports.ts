// Pure report rules: dues aging, sales/profit summaries, dead stock and return rate.
// Phase 2 re-implements the same rules on the server.
import { round2 } from "./money";

const DAY = 86400000;

export const AGING_BUCKETS = ["0 to 30 days", "31 to 60 days", "61 to 90 days", "Over 90 days"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

/** Age in whole days between an invoice date and now (never negative). */
export function ageDays(date: string | Date, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(date).getTime()) / DAY));
}

export function agingBucket(days: number): AgingBucket {
  if (days <= 30) return "0 to 30 days";
  if (days <= 60) return "31 to 60 days";
  if (days <= 90) return "61 to 90 days";
  return "Over 90 days";
}

/** Sums open balances into the four aging buckets. Zero or negative balances are ignored. */
export function agingSummary(rows: readonly { date: string; balance: number }[], now: Date = new Date()) {
  const out: Record<AgingBucket, number> = { "0 to 30 days": 0, "31 to 60 days": 0, "61 to 90 days": 0, "Over 90 days": 0 };
  for (const r of rows) if (r.balance > 0) out[agingBucket(ageDays(r.date, now))] += r.balance;
  return AGING_BUCKETS.map((b) => ({ bucket: b, amount: round2(out[b]) }));
}

export interface SaleLineFact { product_id: string; name: string; category: string; qty: number; sales: number; cost: number }

/** Margin on sales as a percentage with one decimal; 0 when there are no sales. */
export function marginPct(sales: number, cost: number): number {
  return sales > 0 ? Math.round(((sales - cost) / sales) * 1000) / 10 : 0;
}

/** Totals, category split and top products from net sale lines (sales before VAT, cost at landed price). */
export function salesSummary(lines: readonly SaleLineFact[], top = 5) {
  const cats = new Map<string, { sales: number; cost: number }>();
  const prods = new Map<string, SaleLineFact>();
  let sales = 0, cost = 0;
  for (const l of lines) {
    sales += l.sales; cost += l.cost;
    const c = cats.get(l.category) ?? { sales: 0, cost: 0 };
    c.sales += l.sales; c.cost += l.cost; cats.set(l.category, c);
    const p = prods.get(l.product_id) ?? { ...l, qty: 0, sales: 0, cost: 0 };
    p.qty += l.qty; p.sales += l.sales; p.cost += l.cost; prods.set(l.product_id, p);
  }
  const byCategory = [...cats].map(([category, v]) => ({ category, sales: round2(v.sales), cost: round2(v.cost), profit: round2(v.sales - v.cost) }));
  const products = [...prods.values()].map((p) => ({ ...p, sales: round2(p.sales), cost: round2(p.cost), profit: round2(p.sales - p.cost), margin: marginPct(p.sales, p.cost) })).sort((a, b) => b.sales - a.sales);
  const topRows = products.slice(0, top);
  const tSales = topRows.reduce((a, p) => a + p.sales, 0), tCost = topRows.reduce((a, p) => a + p.cost, 0);
  return {
    sales: round2(sales), cost: round2(cost), profit: round2(sales - cost), margin: marginPct(sales, cost),
    byCategory, top: topRows, topTotal: { sales: round2(tSales), cost: round2(tCost), profit: round2(tSales - tCost), margin: marginPct(tSales, tCost) },
  };
}

/** Items with stock on hand and no sale within `days`. */
export function deadStock<T extends { last_sale?: string | undefined; on_hand: number; value: number }>(items: readonly T[], now: Date = new Date(), days = 90) {
  const rows = items.filter((i) => i.on_hand > 0 && (!i.last_sale || ageDays(i.last_sale, now) > days));
  return { rows, count: rows.length, value: round2(rows.reduce((a, r) => a + r.value, 0)) };
}

/** Returns as a share of sales, one decimal. */
export function returnRate(returns: number, sales: number): number {
  return sales > 0 ? Math.round((returns / sales) * 1000) / 10 : 0;
}
