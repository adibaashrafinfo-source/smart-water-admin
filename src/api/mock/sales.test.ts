import { describe, it, expect, beforeEach } from "vitest";
import { reset, _clearCache } from "./db";
import { auth } from "./auth";
import { pos, sales, forecast } from "./sales";

const as = (email: string) => auth.login({ email, password: "Demo@1234" });
const SAMPLE = ["CART-5M-20", "RESIN-CAT-25", "UV-LAMP-40W", "ANTISC-20"];
const QTY = [20, 4, 2, 1];

async function sampleCheckout() {
  const m = await pos.meta();
  const ids = SAMPLE.map((s) => m.products.find((p) => p.sku === s)!);
  const before = ids.map((p) => p.stock);
  const r = await pos.checkout({
    customer_id: "cus-greenfield", price_list: "retail", discount: 2000,
    lines: ids.map((p, i) => ({ product_id: p.id, qty: QTY[i]! })),
    payments: [{ method: "Cash", amount: 42100 }, { method: "bKash", amount: 20000, reference: "TX1" }],
  });
  return { r, ids, before };
}

describe("POS checkout", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("sample bill: total 62,100, PAID, profit 12,200 for admin, stock drops", async () => {
    await as("admin@smartwater.demo");
    const { r, ids, before } = await sampleCheckout();
    expect(r.number).toMatch(/^INV-\d{4}-0413$/);
    const v = await sales.get({ id: r.id });
    expect(v).toMatchObject({ subtotal: 56000, discount: 2000, vat: 8100, total: 62100, paid: 62100, balance: 0, status: "PAID", profit: 12200 });
    const after = await pos.meta();
    ids.forEach((p, i) => expect(after.products.find((x) => x.id === p.id)!.stock).toBe(before[i]! - QTY[i]!));
  });

  it("cashier sees no cost or profit", async () => {
    await as("cashier@smartwater.demo");
    const m = await pos.meta();
    expect(m.show_profit).toBe(false);
    expect(m.products.some((p) => "cost" in p)).toBe(false);
    const { r } = await sampleCheckout();
    const v = await sales.get({ id: r.id });
    expect("profit" in v).toBe(false);
  });

  it("walk-in must pay in full and cashier cannot change prices; failures change nothing", async () => {
    await as("cashier@smartwater.demo");
    const m = await pos.meta();
    const p = m.products.find((x) => x.sku === "CART-5M-20")!;
    await expect(pos.checkout({ customer_id: "cus-walkin", price_list: "retail", discount: 0, lines: [{ product_id: p.id, qty: 1 }], payments: [] })).rejects.toThrow(/Walk-in/);
    await expect(pos.checkout({ customer_id: "cus-walkin", price_list: "retail", discount: 0, lines: [{ product_id: p.id, qty: 1, price: 100 }], payments: [{ method: "Cash", amount: 115 }] })).rejects.toThrow(/cannot change prices/);
    await expect(pos.checkout({ customer_id: "cus-walkin", price_list: "retail", discount: 0, lines: [{ product_id: p.id, qty: 9999 }], payments: [] })).rejects.toThrow(/only/);
    expect((await pos.meta()).products.find((x) => x.id === p.id)!.stock).toBe(p.stock);
  });

  it("partial payment then add payment; public link hides cost", async () => {
    await as("admin@smartwater.demo");
    const m = await pos.meta();
    const p = m.products.find((x) => x.sku === "UV-LAMP-40W")!;
    const r = await pos.checkout({ customer_id: "cus-apex", price_list: "retail", discount: 0, lines: [{ product_id: p.id, qty: 1 }], payments: [{ method: "Cash", amount: 1000 }] });
    expect((await sales.get({ id: r.id })).status).toBe("PARTIAL");
    await sales.receivePayment({ invoice_id: r.id, method: "bKash", amount: 3485 });
    expect((await sales.get({ id: r.id })).status).toBe("PAID");
    const { token } = await sales.shareLink({ invoice_id: r.id });
    const pub = await sales.publicView({ token });
    expect("profit" in pub).toBe(false);
    await expect(sales.publicView({ token: "nope" })).rejects.toThrow(/invalid/);
  });

  it("forecast is for store managers and uses sales history", async () => {
    await as("cashier@smartwater.demo");
    await expect(forecast.reorder({ product_id: "prd-003", warehouse_id: "wh-dhk" })).rejects.toThrow();
    await as("store@smartwater.demo");
    const f = await forecast.reorder({ product_id: "prd-003", warehouse_id: "wh-dhk" });
    expect(f.sold).toBe(20);
    expect(f.lead_time_days).toBeGreaterThan(0);
    expect(["Out of stock", "High", "Medium", "Low"]).toContain(f.risk);
  });
});
