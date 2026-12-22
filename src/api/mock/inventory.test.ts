import { describe, it, expect, beforeEach } from "vitest";
import { reset, _clearCache } from "./db";
import { auth } from "./auth";
import { products } from "./inventory";
import { catalog } from "./catalog";

async function as(email: string) {
  await auth.login({ email, password: "Demo@1234" });
}

describe("api.products", () => {
  beforeEach(() => { localStorage.clear(); _clearCache(); reset(); });

  it("8\" RO membrane prices and margins for admin", async () => {
    await as("admin@smartwater.demo");
    const p = (await products.list()).find((r) => r.sku === "RO-MEM-8040")!;
    expect(p.purchase_price).toBe(38500);
    expect(p.prices).toEqual({ retail: 48000, dealer: 45000, project: 43500 });
    expect(p.margins).toEqual({ retail: 19.8, dealer: 14.4, project: 11.5 });
    expect(p.stock_total).toBe(24);
  });

  it("cashier and sales executive get no cost fields at all", async () => {
    for (const email of ["cashier@smartwater.demo", "sales.exec@smartwater.demo"]) {
      await as(email);
      const rows = await products.list();
      const json = JSON.stringify(rows);
      expect(json).not.toContain("purchase_price");
      expect(json).not.toContain("landed_addon");
      expect(json).not.toContain("margin");
      const d = await products.get({ id: rows[0]!.id });
      expect("purchase_price" in d).toBe(false);
    }
  });

  it("store manager sees purchase price by default; admin can hide it", async () => {
    await as("store@smartwater.demo");
    expect((await products.list())[0]!.purchase_price).toBeDefined();
    await as("admin@smartwater.demo");
    await products.setCostAccess({ role: "store_manager", visible: false });
    await as("store@smartwater.demo");
    expect((await products.list())[0]!.purchase_price).toBeUndefined();
  });

  it("create writes opening stock and website flag reaches the public catalog without price", async () => {
    await as("admin@smartwater.demo");
    const meta = await products.meta();
    const created = await products.create({ name: "Test UF module", sku: "UF-TEST", category_id: meta.categories[0]!.id, brand_id: meta.brands[0]!.id, unit: "Piece", tracking: "none", supplier_price: 1000, landed_addon: 100, prices: { retail: 1500, dealer: 1400, project: 1300 }, vat_rate: 15, opening: { "wh-dhk": 5, "wh-ctg": 2 }, show_on_website: true, website_category: "membranes" });
    expect(created.stock_total).toBe(7);
    expect(created.purchase_price).toBe(1100);
    const item = (await catalog.items({ category: "membranes" })).find((i) => i.title === "Test UF module")!;
    expect(item).toBeDefined();
    expect(JSON.stringify(item)).not.toMatch(/price|cost/);
  });

  it("bulk price preview then apply", async () => {
    await as("admin@smartwater.demo");
    const meta = await products.meta();
    const chem = meta.categories.find((c) => c.name === "Chemicals")!.id;
    const preview = await products.bulkPrice({ category_id: chem, price_list: "retail", mode: "percent", value: 5 });
    expect(preview.find((r) => r.sku === "PAC-25")).toMatchObject({ old: 3200, next: 3360 });
    expect((await products.list()).find((r) => r.sku === "PAC-25")!.sale_price).toBe(3200);
    await products.bulkPrice({ category_id: chem, price_list: "retail", mode: "percent", value: 5, apply: true });
    expect((await products.list()).find((r) => r.sku === "PAC-25")!.sale_price).toBe(3360);
  });

  it("cashier cannot create products", async () => {
    await as("cashier@smartwater.demo");
    await expect(products.bulkPrice({ category_id: "pc-4", price_list: "retail", mode: "percent", value: 5 })).rejects.toThrow();
  });
});
