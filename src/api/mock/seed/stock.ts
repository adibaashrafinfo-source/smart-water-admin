// Stock and purchase seed: transfers in transit, lots near expiry, POs (PO-0044 etc.), supplier payments and
// a few ledger movements. Openings are raised by the history so warehouse totals still match the design.
import type { MockDBShape } from "../model";
import type { InvMovement, InvProduct, StockSeed, PurchaseOrder, PoLine } from "../inventory-model";

const DAY = 86400000;
const at = (now: number, days: number, h = 10, m = 0) => { const d = new Date(now + days * DAY); d.setHours(h, m, 0, 0); return new Date(days <= 0 ? Math.min(d.getTime(), now - 3600000) : d.getTime()).toISOString(); };
const dateOnly = (now: number, days: number) => at(now, days).slice(0, 10);

export function applyStockSeed(db: MockDBShape, nowDate = new Date()): void {
  if (Array.isArray(db["purchase_orders"])) return;
  const now = nowDate.getTime();
  const products = (db["products"] ?? []) as InvProduct[];
  const moves = (db["stock_movements"] ?? []) as InvMovement[];
  const pid = (sku: string) => products.find((p) => p.sku === sku)?.id ?? "";
  let next = moves.reduce((a, m) => Math.max(a, m.id), 0) + 1;

  const history: Array<[string, string, number, InvMovement["move_type"], string, string, string]> = [
    ["CART-5M-20", "wh-dhk", -20, "sale", "INV-2026-0412", at(now, -8, 11, 42), "Cashier"],
    ["RESIN-CAT-25", "wh-dhk", -4, "sale", "INV-2026-0412", at(now, -8, 11, 42), "Cashier"],
    ["UV-LAMP-40W", "wh-ctg", -1, "adjustment", "Damaged in store", at(now, -10, 12, 5), "Store manager"],
    ["RO-MEM-4040", "wh-dhk", -6, "transfer_out", "TR-0086", at(now, -2, 15, 20), "Store manager"],
    ["PAC-25", "wh-dhk", -10, "transfer_out", "TR-0087", at(now, 0, 9, 15), "Store manager"],
  ];
  for (const m of moves) if (m.move_type === "opening") m.created_at = at(now, -40, 9, 0);
  for (const [sku, wh, qty, type, ref, when, user] of history) {
    const id = pid(sku);
    if (!id) continue;
    const opening = moves.find((m) => m.product_id === id && m.warehouse_id === wh && m.move_type === "opening");
    if (opening) opening.qty -= qty;
    moves.push({ id: next++, product_id: id, warehouse_id: wh, qty, move_type: type, ref_label: ref, user_name: user, created_at: when, is_demo: true });
  }

  const line = (sku: string, qty: number, price: number, received = 0): PoLine => ({ id: `pol-${sku}`, product_id: pid(sku), qty, supplier_price: price, received_qty: received });
  const po = (p: Omit<PurchaseOrder, "attachments" | "grns" | "allocation" | "charges"> & Partial<Pick<PurchaseOrder, "charges" | "grns">>): PurchaseOrder =>
    ({ attachments: [], grns: [], allocation: "value", charges: { freight: 0, customs: 0, cnf: 0, other: 0 }, is_demo: true, ...p });
  const orders: PurchaseOrder[] = [
    po({ id: "po-0045", number: "PO-0045", supplier_id: "sup-5", po_type: "Local", date: dateOnly(now, -2), expected_date: dateOnly(now, 5), due_date: dateOnly(now, 12), status: "PO raised",
      lines: [line("PRESS-GAUGE", 40, 450), line("SOL-VALVE-1", 10, 1600)], paid: 0, milestones: { raised: at(now, -2) } }),
    po({ id: "po-0044", number: "PO-0044", supplier_id: "sup-1", po_type: "Import", date: dateOnly(now, -20), expected_date: dateOnly(now, 2), due_date: dateOnly(now, 11), status: "At customs",
      lines: [line("RO-MEM-8040", 20, 36000)], charges: { freight: 20000, customs: 22000, cnf: 8000, other: 0 }, paid: 200000, currency_note: "Proforma in USD; booked in BDT.",
      milestones: { raised: at(now, -20), shipped: at(now, -16), customs: at(now, 0, 8) } }),
    po({ id: "po-0043", number: "PO-0043", supplier_id: "sup-3", po_type: "Local", date: dateOnly(now, -12), due_date: dateOnly(now, 6), status: "Part received",
      lines: [line("PAC-25", 50, 2400, 30), line("SBS-25", 20, 1900, 20), line("CLEAN-25", 5, 6400)], paid: 0,
      milestones: { raised: at(now, -12), shipped: at(now, -10), received: at(now, -9), received_wh: "wh-dhk" }, grns: [{ number: "GRN-0031", warehouse_id: "wh-dhk", at: at(now, -9, 16, 30), by: "Store manager" }] }),
    po({ id: "po-0042", number: "PO-0042", supplier_id: "sup-4", po_type: "Local", date: dateOnly(now, -18), due_date: dateOnly(now, -3), status: "Received, paid",
      lines: [line("CART-5M-20", 270, 180, 270), line("CART-1M-20", 70, 220, 70)], paid: 64000,
      milestones: { raised: at(now, -18), shipped: at(now, -17), received: at(now, -15), received_wh: "wh-dhk", paid: at(now, -5) }, grns: [{ number: "GRN-0030", warehouse_id: "wh-dhk", at: at(now, -15), by: "Store manager" }] }),
    po({ id: "po-0041", number: "PO-0041", supplier_id: "sup-2", po_type: "Import", date: dateOnly(now, -28), expected_date: dateOnly(now, 14), due_date: dateOnly(now, 26), status: "Shipped",
      lines: [line("RO-MEM-4040", 20, 13500)], charges: { freight: 15000, customs: 18000, cnf: 6000, other: 0 }, paid: 0, milestones: { raised: at(now, -28), shipped: at(now, -6) } }),
  ];

  const lots = [
    ["PAC-25", "wh-dhk", "B-2410", 44, 6], ["ANTISC-20", "wh-dhk", "A-2409", 57, 3], ["SBS-25", "wh-ctg", "S-2408", 70, 5],
    ["CLEAN-25", "wh-dhk", "C-2410", 38, 2], ["MN-SAND-25", "wh-ctg", "M-2407", 52, 3], ["SBS-25", "wh-dhk", "S-2409", 31, 4],
  ] as const;

  const seed: StockSeed = {
    stock_transfers: [
      { id: "tr-0086", number: "TR-0086", from_warehouse_id: "wh-dhk", to_warehouse_id: "wh-ctg", product_id: pid("RO-MEM-4040"), qty: 6, status: "In transit", sent_by_name: "Store manager", sent_at: at(now, -2, 15, 20) },
      { id: "tr-0087", number: "TR-0087", from_warehouse_id: "wh-dhk", to_warehouse_id: "wh-ctg", product_id: pid("PAC-25"), qty: 10, status: "In transit", sent_by_name: "Store manager", sent_at: at(now, 0, 9, 15) },
    ],
    stock_lots: lots.map(([sku, wh, lot, days, qty], i) => ({ id: `lot-${i + 1}`, product_id: pid(sku), warehouse_id: wh, lot_no: lot, expiry_date: dateOnly(now, days), qty, created_at: at(now, -60) })),
    purchase_orders: orders,
    supplier_payments: [
      { id: "sp-1", supplier_id: "sup-1", purchase_id: "po-0044", amount: 200000, method: "Bank", reference: "LC margin", paid_at: at(now, -19), paid_by_name: "Accounts" },
      { id: "sp-2", supplier_id: "sup-4", purchase_id: "po-0042", amount: 64000, method: "Bank", reference: "CHQ 448812", paid_at: at(now, -5), paid_by_name: "Accounts" },
    ],
  };
  Object.assign(db, seed);
  db.counters = { ...db.counters, TR: Math.max(db.counters["TR"] ?? 0, 87), PO: Math.max(db.counters["PO"] ?? 0, 45), GRN: Math.max(db.counters["GRN"] ?? 0, 31) };
}
