import { beforeEach, describe, expect, it } from "vitest";
import { reset, _clearCache } from "./db";
import { api } from "../index";

const as = (email: string) => api.auth.login({ email, password: "Demo@1234" });
const ADMIN = "admin@smartwater.demo", STORE = "store@smartwater.demo", ENG = "engineer@smartwater.demo", ACC = "accounts@smartwater.demo", CASH = "cashier@smartwater.demo";

async function newPo(price: number, qty: number) {
  const meta = await api.purchases.meta();
  const product = meta.products[0]!;
  const supplier = meta.suppliers.find((s) => s.type === "Overseas") ?? meta.suppliers[0]!;
  return api.purchases.create({ supplier_id: supplier.id, po_type: "Import", date: "2026-11-01", lines: [{ product_id: product.id, qty, supplier_price: price }], charges: { freight: 0, customs: 0, cnf: 0, other: 0 }, allocation: "value" });
}

describe("PO approval above BDT 50,000", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("a store manager's big order waits; ship, receive and pay are blocked until an admin approves", async () => {
    await as(STORE);
    const po = await newPo(1000, 60); // 60,000
    expect(po.approval?.status).toBe("Pending");
    await expect(api.purchases.update({ id: po.id, status: "Shipped" })).rejects.toThrow(/approval/);
    const wh = (await api.purchases.meta()).warehouses[0]!.id;
    await expect(api.purchases.receiveGoods({ id: po.id, warehouse_id: wh, lines: [{ line_id: po.lines[0]!.id, qty: 1 }] })).rejects.toThrow(/approval/);
    await expect(api.procurement.decidePo({ id: po.id, approve: true })).rejects.toThrow(); // store manager cannot approve
    expect((await api.procurement.overview()).pending_pos.map((p) => p.id)).toContain(po.id);

    await as(ADMIN);
    const ok = await api.procurement.decidePo({ id: po.id, approve: true, note: "ok" });
    expect(ok.approval?.status).toBe("Approved");
    await as(STORE);
    await api.purchases.update({ id: po.id, status: "Shipped" });
    await api.purchases.receiveGoods({ id: po.id, warehouse_id: wh, lines: [{ line_id: po.lines[0]!.id, qty: 1 }] });
  });

  it("small orders and admin orders need no wait; reject cancels", async () => {
    await as(STORE);
    expect((await newPo(1000, 50)).approval).toBeUndefined(); // exactly 50,000
    const big = await newPo(1000, 51);
    await as(ADMIN);
    expect((await newPo(1000, 80)).approval?.status).toBe("Approved"); // admin raised it
    const rej = await api.procurement.decidePo({ id: big.id, approve: false, note: "too expensive" });
    expect(rej.status).toBe("Cancelled");
    expect(rej.approval?.status).toBe("Rejected");
  });
});

describe("purchase requests", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("engineer asks, store manager approves, then an order is made from it", async () => {
    await as(ENG);
    const meta = await api.procurement.requestMeta();
    const p = meta.products[0]!;
    const r = await api.procurement.requestSave({ for_label: "Project: test", urgency: "Urgent", lines: [{ product_id: p.id, qty: 4 }] });
    expect(r.number).toMatch(/^PR-\d{4}$/);
    const mine = await api.procurement.requests();
    expect(mine.own_only).toBe(true);
    expect(mine.rows.every((x) => x.requested_by === "u-eng")).toBe(true);
    await expect(api.procurement.requestDecide({ id: r.id, approve: true })).rejects.toThrow();
    await expect(api.procurement.shipments()).rejects.toThrow();

    await as(STORE);
    await expect(api.procurement.requestToPo({ id: r.id, supplier_id: meta.suppliers[0]!.id, po_type: "Local", prices: {} })).rejects.toThrow(/Approve/);
    await api.procurement.requestDecide({ id: r.id, approve: true, note: "yes" });
    const line = (await api.procurement.requests()).rows.find((x) => x.id === r.id)!.lines[0]!;
    const res = await api.procurement.requestToPo({ id: r.id, supplier_id: meta.suppliers[0]!.id, po_type: "Local", prices: { [line.id]: 500 } });
    expect(res.po_number).toMatch(/^PO-/);
    const after = (await api.procurement.requests()).rows.find((x) => x.id === r.id)!;
    expect(after.status).toBe("Ordered");
    expect(after.po_number).toBe(res.po_number);
    await expect(api.procurement.requestToPo({ id: r.id, supplier_id: meta.suppliers[0]!.id, po_type: "Local", prices: { [line.id]: 500 } })).rejects.toThrow(/already/);
  });

  it("empty requests are refused; low stock suggestions come from reorder levels", async () => {
    await as(STORE);
    await expect(api.procurement.requestSave({ for_label: "x", lines: [{ qty: 0, name: "nothing" }] })).rejects.toThrow(/at least one/);
    const low = await api.procurement.lowStock();
    expect(Array.isArray(low)).toBe(true);
    for (const l of low) expect(l.on_hand).toBeLessThanOrEqual(l.reorder_level);
  });
});

describe("import shipments", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("LC shipment follows its stages, the PO tracker follows the shipment, and charges feed landed cost", async () => {
    await as(STORE);
    const po = await newPo(2000, 10); // 20,000: no approval
    const s = await api.procurement.shipmentSave({ po_id: po.id, lc_number: "LC-TEST-1", lc_bank: "Test Bank", lc_expiry: "2030-01-01", eta: "2030-02-01", charges: { freight: 10000, duty: 6000, vat_ait: 2000, cnf: 1000, transport: 500, other: 500 } });
    expect(s.stage).toBe("LC opened");
    expect(s.cost_total).toBe(20000);
    await expect(api.procurement.shipmentSave({ po_id: po.id })).rejects.toThrow(/already has/);

    let poNow = (await api.purchases.list()).find((p) => p.id === po.id)!;
    expect(poNow.charges).toEqual({ freight: 10000, customs: 8000, cnf: 1000, other: 1000 });
    expect(poNow.landed.lines[0]!.addon).toBe(2000); // 20,000 extra over 10 pieces

    await api.procurement.shipmentStage({ id: s.id });
    poNow = (await api.purchases.list()).find((p) => p.id === po.id)!;
    expect(poNow.status).toBe("Shipped");
    await api.procurement.shipmentStage({ id: s.id, stage: "Customs clearing" });
    poNow = (await api.purchases.list()).find((p) => p.id === po.id)!;
    expect(poNow.status).toBe("At customs");
    await expect(api.procurement.shipmentStage({ id: s.id, stage: "Shipped" })).rejects.toThrow();

    const rec = await api.procurement.receiving();
    const row = rec.rows.find((r) => r.id === po.id)!;
    expect(row.shipment?.stage).toBe("Customs clearing");
    await api.purchases.receiveGoods({ id: po.id, warehouse_id: rec.warehouses[0]!.id, lines: [{ line_id: row.lines[0]!.line_id, qty: 10 }] });
    await api.procurement.shipmentStage({ id: s.id, stage: "Delivered" });
    poNow = (await api.purchases.list()).find((p) => p.id === po.id)!;
    expect(poNow.status).toMatch(/Received/);
    const list = await api.procurement.shipments();
    expect(list.rows.find((r) => r.id === s.id)!.eta_flag).toBe("done");
  });

  it("an unapproved PO cannot be shipped through a shipment either", async () => {
    await as(STORE);
    const po = await newPo(1000, 70);
    await expect(api.procurement.shipmentSave({ po_id: po.id })).rejects.toThrow(/approval/);
  });

  it("who may see what", async () => {
    await as(ACC);
    await expect(api.procurement.overview()).rejects.toThrow(/access/i); // Accounts Manager sees only Accounts
    await as(CASH);
    await expect(api.procurement.overview()).rejects.toThrow();
  });

  it("demo data: shipments follow demo purchase orders and the overview adds up", async () => {
    await as(ADMIN);
    const o = await api.procurement.overview();
    const list = await api.procurement.shipments();
    expect(list.rows.length).toBeGreaterThan(0);
    expect(o.shipments.active).toBe(list.rows.filter((r) => r.stage !== "Delivered").length);
    expect(o.pending_requests).toBeGreaterThan(0);
    expect((await api.procurement.suppliers()).length).toBeGreaterThan(0);
  });
});
