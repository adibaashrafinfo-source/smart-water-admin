// Demo sales history for the inventory dashboard, sales, parties and reports screens.
// Seeded invoices do not create stock movements: opening stock already reflects the design totals.
import { posTotals } from "@/lib/rules/pos";
import { round2 } from "@/lib/rules/money";
import type { InvoiceLine, SalesInvoice, SalePayment, PosCustomer, DocRef, Quotation, ProjectJob } from "../sales";

const DAY = 86400000;

interface Ctx {
  products: { id: string; sku: string; name: string; unit?: string | undefined }[];
  product_costs: { product_id: string; purchase_price?: number | undefined }[];
  product_prices: { product_id: string; price_list: string; price: number }[];
}

export const EXTRA_CUSTOMERS: Omit<PosCustomer, "created_at">[] = [
  { id: "cus-hillview", name: "Hillview Hotel", phone: "[Customer phone]", address: "Chattogram", city: "Chattogram", customer_type: "Corporate", credit_limit: 100000, owner_id: "u-se", is_demo: true },
  { id: "cus-riverside", name: "Riverside Water Dealers", phone: "[Customer phone]", address: "Chattogram", city: "Chattogram", customer_type: "Dealer", credit_limit: 200000, owner_id: "u-se", is_demo: true },
  { id: "cus-meghna", name: "Meghna Steel Ltd.", phone: "[Customer phone]", address: "Narayanganj", city: "Narayanganj", customer_type: "Corporate", credit_limit: 800000, owner_id: "u-sm", is_demo: true },
  { id: "cus-bluelagoon", name: "Blue Lagoon Resort", phone: "[Customer phone]", address: "Cox's Bazar", city: "Cox's Bazar", customer_type: "Corporate", credit_limit: 300000, owner_id: "u-se", is_demo: true },
];
/** Party details added to the Prompt 8 customers. */
export const CUSTOMER_PATCH: Record<string, Partial<PosCustomer>> = {
  "cus-walkin": { name: "Walk-in customers", customer_type: "Cash", city: "Dhaka", address: "Cash counter" },
  "cus-greenfield": { customer_type: "Corporate", city: "Dhaka", owner_id: "u-sm" },
  "cus-apex": { name: "Apex Textile", customer_type: "Corporate", city: "Narayanganj", owner_id: "u-sm" },
  "cus-sunrise": { customer_type: "Corporate", city: "Chattogram", owner_id: "u-se" },
  "cus-delta": { customer_type: "Corporate", city: "Dhaka", owner_id: "u-sm" },
};

// 30-day volume by product: [sku, qty, unit price (optional, list price otherwise)]
const VOLUME: [string, number, number?][] = [
  ["RO-MEM-8040", 10, 47200], ["RO-MEM-4040", 40], ["NF-4040", 14], ["RO-SW-8040", 2],
  ["RESIN-CAT-25", 46], ["RESIN-AN-25", 12], ["SAND-25", 60], ["CARBON-25", 20], ["MN-SAND-25", 15], ["RESIN-MB-25", 10],
  ["ANTISC-20", 21], ["PAC-25", 60], ["SBS-25", 25], ["CLEAN-25", 10], ["NAOH-25", 20],
  ["DOS-PUMP", 6], ["BOOST-1HP", 8], ["FRP-1054", 5], ["MPV-2", 4], ["FRP-H-4040", 3],
  ["CART-5M-20", 1060], ["CART-1M-20", 60], ["CART-BB-20", 10], ["UV-LAMP-40W", 47],
];
// Who buys, in rotation. Walk-in bills are small POS sales.
const BUYERS = ["cus-greenfield", "cus-walkin", "cus-apex", "cus-riverside", "cus-greenfield", "cus-walkin", "cus-hillview", "cus-sunrise", "cus-greenfield", "cus-delta", "cus-riverside", "cus-walkin"];
const CASHIERS = [["u-cash", "Sumon Mia"], ["u-admin", "Admin"]] as const;

export function buildSalesHistory(db: Ctx, now = new Date()) {
  const bySku = (s: string) => db.products.find((p) => p.sku === s)!;
  const cost = (id: string) => db.product_costs.find((c) => c.product_id === id)?.purchase_price ?? 0;
  const price = (id: string, list: string) => db.product_prices.find((r) => r.product_id === id && r.price_list === list)?.price ?? 0;
  const at = (daysAgo: number, h: number, m = 0) => { const d = new Date(now.getTime() - daysAgo * DAY); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const ln = (sku: string, qty: number, list = "retail", p?: number): InvoiceLine => { const x = bySku(sku); return { product_id: x.id, name: x.name, sku, unit: x.unit ?? "Piece", qty, price: p ?? price(x.id, list), cost: cost(x.id) }; };
  const y = now.getFullYear();
  const no = (n: number) => `INV-${y}-${String(n).padStart(4, "0")}`;

  const invoices: SalesInvoice[] = [];
  const payments: SalePayment[] = [];
  const make = (n: number, customer_id: string, lines: InvoiceLine[], when: string, opts: { due?: number; total?: number; channel?: SalesInvoice["channel"]; list?: string; wh?: string; cashier?: readonly [string, string]; method?: SalePayment["method"] } = {}) => {
    const t = posTotals(lines, 0, 15);
    const total = opts.total ?? t.total;
    const discount = opts.total ? round2(t.subtotal - opts.total / 1.15) : 0;
    const taxable = round2(t.subtotal - discount);
    const paid = round2(Math.max(0, total - (opts.due ?? 0)));
    const [cid, cname] = opts.cashier ?? CASHIERS[0];
    const inv: SalesInvoice = {
      id: no(n).toLowerCase(), number: no(n), customer_id, warehouse_id: opts.wh ?? "wh-dhk", price_list: opts.list ?? "retail", lines,
      subtotal: t.subtotal, discount, vat_rate: 15, vat: round2(total - taxable), total, cost_total: round2(lines.reduce((a, l) => a + l.qty * (l.cost ?? 0), 0)),
      paid, cashier_id: cid, cashier_name: cname, created_at: when, channel: opts.channel ?? (customer_id === "cus-walkin" ? "POS" : "Order"), is_demo: true,
    };
    invoices.push(inv);
    if (paid > 0) payments.push({ id: `pay-h-${n}`, invoice_id: inv.id, method: opts.method ?? (customer_id === "cus-walkin" ? "Cash" : "Bank"), amount: paid, at: when, by_name: cname });
    return inv;
  };

  // Older open invoices for the dues-aging view.
  make(301, "cus-meghna", [ln("RO-MEM-4040", 20, "dealer")], at(40, 12), { due: 221000 });
  make(302, "cus-delta", [ln("FRP-1465", 6)], at(55, 15), { due: 169050 });
  make(303, "cus-sunrise", [ln("MH-8040-2", 2)], at(75, 11), { due: 140000 });
  make(304, "cus-hillview", [ln("SS-H-20-5", 2), ln("TDS-METER", 10)], at(110, 16), { due: 80000, wh: "wh-ctg" });

  // 30 days of filler sales spread over 52 bills, numbered 0340 upwards (0388 and 0408+ are design bills).
  const N = 52;
  const baskets: InvoiceLine[][] = Array.from({ length: N }, () => []);
  VOLUME.forEach(([sku, qty, p], s) => {
    const chunks = Math.min(qty, sku.startsWith("CART") ? 8 : 5);
    let left = qty;
    for (let j = 0; j < chunks; j++) {
      const q = j === chunks - 1 ? left : Math.round(qty / chunks);
      left -= q;
      if (q <= 0) continue;
      const b = baskets[(s * 7 + j * 11) % N]!;
      const ex = b.find((l) => l.sku === sku);
      if (ex) ex.qty += q; else b.push(ln(sku, q, "retail", p));
    }
  });
  let n = 340;
  const filler: SalesInvoice[] = [];
  baskets.forEach((lines, i) => {
    if (n === 388) n++;
    if (!lines.length) lines.push(ln("SAND-25", 2));
    const cust = BUYERS[i % BUYERS.length]!;
    const daysAgo = i < 10 ? 0 : Math.min(29, 1 + Math.floor(((i - 10) * 29) / (N - 10)));
    const list = cust === "cus-riverside" ? "dealer" : "retail";
    const fixed = lines.map((l) => (list === "dealer" && l.sku !== "RO-MEM-8040" ? { ...l, price: price(l.product_id, "dealer") } : l));
    filler.push(make(n++, cust, fixed, at(daysAgo, 9 + (i % 8), (i * 13) % 60), { list, wh: i % 5 === 3 ? "wh-ctg" : "wh-dhk", cashier: CASHIERS[i % 3 === 0 ? 1 : 0] }));
  });
  // Recent dues: Riverside 1.1 L, plus open balances on Sunrise and Delta bills.
  const owe = (cust: string, amount: number) => {
    let left = amount;
    for (const inv of filler.filter((x) => x.customer_id === cust).sort((a, b) => b.total - a.total)) {
      const take = Math.min(left, inv.total);
      inv.paid = round2(inv.total - take);
      const pay = payments.find((p) => p.invoice_id === inv.id);
      if (pay) pay.amount = inv.paid;
      left -= take;
      if (left <= 0) break;
    }
  };
  owe("cus-riverside", 110000);
  owe("cus-sunrise", 180000);
  owe("cus-delta", 150000);
  owe("cus-hillview", 0);
  for (let i = payments.length - 1; i >= 0; i--) if (payments[i]!.amount <= 0) payments.splice(i, 1);

  // Bills named in the design.
  make(388, "cus-greenfield", [ln("RO-MEM-8040", 2), ln("RESIN-CAT-25", 4), ln("CART-5M-20", 40)], at(15, 12), { total: 148000 });
  make(408, "cus-walkin", [ln("PAC-25", 1), ln("CART-1M-20", 5)], at(10, 17, 5), { total: 5750, cashier: CASHIERS[0] });
  make(409, "cus-hillview", [ln("UV-LAMP-40W", 4), ln("CART-5M-20", 30), ln("PRESS-GAUGE", 10)], at(9, 15, 20), { total: 38600, due: 38600, wh: "wh-ctg" });
  make(410, "cus-apex", [ln("RO-MEM-4040", 2), ln("RESIN-CAT-25", 8), ln("SAND-25", 14)], at(9, 11, 30), { total: 124000, due: 50000 });
  make(411, "cus-walkin", [ln("TDS-METER", 2)], at(8, 10, 15), { total: 3450 });

  // One sale return in the last 30 days.
  const retInv = filler.find((x) => x.customer_id === "cus-greenfield" && x.lines.some((l) => l.sku === "RESIN-CAT-25" && l.qty >= 4)) ?? filler[0]!;
  const retLine = retInv.lines.find((l) => l.sku === "RESIN-CAT-25") ?? retInv.lines[0]!;
  const rq = Math.min(4, retLine.qty);
  retLine.returned_qty = rq;
  const docs: DocRef[] = [{ id: "cn-h-1", number: `CN-${y}-0007`, invoice_id: retInv.id, kind: "credit_note", outcome: "Credit note", amount: round2(rq * retLine.price * 1.15), lines: [{ product_id: retLine.product_id, qty: rq }], at: at(6, 14), by_name: "Kamal Hossain" }];

  const qline = (sku: string, qty: number) => ({ ...ln(sku, qty, "project") });
  const quotations: Quotation[] = [
    { id: "qt-2026-0146", number: `QT-${y}-0146`, customer_id: "cus-meghna", status: "Accepted", owner_id: "u-sm", lines: [qline("RO-MEM-8040", 12), qline("HP-PUMP-55", 1), qline("MH-8040-2", 2), qline("FRP-1465", 4), qline("DOS-PUMP", 2), qline("COND-METER", 2)], service: 1174750, accepted_at: at(2, 11), is_demo: true },
    { id: "qt-2026-0141", number: `QT-${y}-0141`, customer_id: "cus-greenfield", status: "Accepted", owner_id: "u-se", lines: [qline("RO-MEM-4040", 8), qline("RESIN-CAT-25", 20), qline("CART-5M-40", 20)], service: 267410, accepted_at: at(4, 16), is_demo: true },
  ];
  const projects: ProjectJob[] = [
    { id: "prj-0012", number: "PRJ-0012", name: "Blue Lagoon pool plant", customer_id: "cus-bluelagoon", engineer_id: "u-eng", owner_id: "u-se", stage: "Installation", materials: [["POOL-SF-600", 1], ["POOL-PUMP-15", 2], ["POOL-CL-50", 4], ["POOL-PH-25", 6], ["MPV-2", 1]].map(([s, q]) => { const p = bySku(s as string); return { product_id: p.id, name: p.name, sku: s as string, unit: p.unit ?? "Piece", planned: q as number, issued: 0 }; }), issues: [], is_demo: true },
    { id: "prj-0011", number: "PRJ-0011", name: "Meghna Steel RO plant", customer_id: "cus-meghna", engineer_id: "u-eng", owner_id: "u-sm", stage: "Survey done", materials: [["RO-MEM-8040", 6], ["FRP-1465", 2]].map(([s, q]) => { const p = bySku(s as string); return { product_id: p.id, name: p.name, sku: s as string, unit: p.unit ?? "Piece", planned: q as number, issued: 0 }; }), issues: [], is_demo: true },
  ];
  return { invoices, payments, docs, quotations, projects };
}
