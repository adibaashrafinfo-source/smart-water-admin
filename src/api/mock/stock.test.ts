import { describe, it, expect, beforeEach } from "vitest";
import { reset, _clearCache } from "./db";
import { auth } from "./auth";
import { products } from "./inventory";
import { stock, purchases, suppliers } from "./stock";

const as = (email: string) => auth.login({ email, password: "Demo@1234" });
const ro = async () => (await products.list()).find((r) => r.sku === "RO-MEM-8040")!;

describe("stock and purchases", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("design stock totals survive the ledger history", async () => {
    await as("admin@smartwater.demo");
    const { rows } = await stock.levels();
    const by = (sku: string) => rows.find((r) => r.sku === sku)!;
    expect(by("CART-5M-20").stock).toEqual({ "wh-dhk": 210, "wh-ctg": 110 });
    expect(by("PAC-25").stock).toEqual({ "wh-dhk": 6, "wh-ctg": 3 });
    expect(by("RESIN-AN-25").status).toBe("Reorder now");
    expect((await stock.transfers({ status: "In transit" })).length).toBe(2);
    expect((await stock.lotsNearExpiry({ days: 60 })).length).toBe(5);
  });

  it("receive PO-0044 into Dhaka: price 38,500, add-on 2,500, +20 stock, GRN, Received", async () => {
    await as("admin@smartwater.demo");
    const po = (await purchases.list()).find((p) => p.number === "PO-0044")!;
    expect(po.landed.lines[0]!.addon).toBe(2500);
    expect(po.landed.total).toBe(770000);
    const before = await ro();
    const r = await purchases.receiveGoods({ id: po.id, warehouse_id: "wh-dhk", lines: [{ line_id: po.lines[0]!.id, qty: 20 }] });
    expect(r.grn_number).toBe("GRN-0032");
    expect(r.purchase.status).toBe("Received");
    const after = await ro();
    expect(after.purchase_price).toBe(38500);
    expect(after.landed_addon).toBe(2500);
    expect(after.stock["wh-dhk"]).toBe((before.stock["wh-dhk"] ?? 0) + 20);
    const ledger = await stock.ledger({ limit: 1 });
    expect(ledger[0]).toMatchObject({ type: "purchase", qty: 20, reference: "GRN-0032", warehouse: "Dhaka" });
  });

  it("transfer send, receive, cancel and negative stock blocked", async () => {
    await as("store@smartwater.demo");
    const an = (await stock.levels()).rows.find((r) => r.sku === "RESIN-AN-25")!;
    await expect(stock.transferSend({ from_warehouse_id: "wh-dhk", to_warehouse_id: "wh-ctg", product_id: an.id, qty: 5 })).rejects.toThrow(/below zero/);
    const t = await stock.transferSend({ from_warehouse_id: "wh-dhk", to_warehouse_id: "wh-ctg", product_id: an.id, qty: 2 });
    expect(t.number).toBe("TR-0088");
    await stock.transferReceive({ id: t.id });
    const row = (await stock.levels()).rows.find((r) => r.id === an.id)!;
    expect(row.stock).toEqual({ "wh-dhk": 2, "wh-ctg": 5 });
    const t2 = await stock.transferSend({ from_warehouse_id: "wh-dhk", to_warehouse_id: "wh-ctg", product_id: an.id, qty: 1 });
    await stock.transferCancel({ id: t2.id });
    expect((await stock.levels()).rows.find((r) => r.id === an.id)!.stock["wh-dhk"]).toBe(2);
  });

  it("adjust needs a reason; count differences become adjustments", async () => {
    await as("admin@smartwater.demo");
    const uv = (await stock.levels()).rows.find((r) => r.sku === "UV-LAMP-40W")!;
    await expect(stock.adjust({ product_id: uv.id, warehouse_id: "wh-ctg", mode: "delta", qty: -1, reason: "" })).rejects.toThrow(/reason/);
    const r = await stock.adjust({ product_id: uv.id, warehouse_id: "wh-ctg", mode: "set", qty: 4, reason: "Count correction" });
    expect(r.after).toBe(4);
    const c = await stock.confirmCount({ warehouse_id: "wh-ctg", counts: [{ product_id: uv.id, counted: 5 }] });
    expect(c.adjusted).toBe(1);
  });

  it("only admin, store manager and accounts read; supplier pay reduces payable", async () => {
    await as("sales.manager@smartwater.demo");
    await expect(stock.levels()).rejects.toThrow();
    await as("accounts@smartwater.demo");
    const s = await purchases.summary();
    expect(s.payable).toBe(980000);
    await expect(stock.adjust({ product_id: "prd-001", warehouse_id: "wh-dhk", mode: "delta", qty: 1, reason: "Found" })).rejects.toThrow();
    await suppliers.pay({ supplier_id: "sup-3", purchase_id: "po-0043", amount: 90000, method: "Bank" });
    expect((await purchases.summary()).payable).toBe(890000);
  });
});
