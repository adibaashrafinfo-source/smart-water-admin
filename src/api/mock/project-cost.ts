// Project costing: what the project cost us, and the profit that commission is paid on.
import { round2 } from "@/lib/rules/money";
import { costOf, type DB, type ProjectJob } from "./sales";

/** Materials issued from stock (at the product's current cost) + other costs typed in (transport, labour, site expenses). */
export function projectCosting(db: DB, p: ProjectJob) {
  const value = p.value ?? 0;
  const materials = round2((p.issues ?? []).reduce((a, i) => a + i.lines.reduce((b, l) => b + l.qty * costOf(db, l.product_id), 0), 0));
  const other = round2((p.costs ?? []).reduce((a, c) => a + c.amount, 0));
  const total = round2(materials + other);
  const profit = round2(Math.max(0, value - total));
  return { value, materials, other, total, profit, margin_pct: value > 0 ? Math.round(((value - total) / value) * 1000) / 10 : 0 };
}
