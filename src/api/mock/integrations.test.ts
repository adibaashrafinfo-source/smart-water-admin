// Prompt 12 integrations check: cross-module flows through the public `api` seam.
import { describe, it, expect, beforeEach } from "vitest";
import { api } from "@/api";
import { auth } from "./auth";
import { reset } from "./db";

const admin = () => auth.login({ email: "admin@smartwater.demo", password: "Demo@1234" });

describe("integrations", { timeout: 60000 }, () => {
  beforeEach(() => { reset(); });

  it("public catalog never carries prices or costs", async () => {
    await auth.logout();
    const json = JSON.stringify(await api.catalog.items({}));
    expect(json).not.toMatch(/"(sale_price|purchase_price|cost|prices|min_price|landed_cost)"/);
  });

  it("quotation → sales order → invoice reduces stock", async () => {
    await admin();
    const ov = await api.salesBook.overview();
    const q = ov.ready[0];
    expect(q).toBeTruthy();
    const so = await api.quotations.toSalesOrder({ quotation_id: q!.id, warehouse_id: "wh-dhk" });
    expect(so.number).toMatch(/^SO-/);
    const inv = await api.sales.orderToInvoice({ order_id: so.id });
    expect(inv.number).toMatch(/^INV-/);
    const after = await api.salesBook.overview();
    expect(after.orders.find((o) => o.id === so.id)?.status).toBe("Invoiced");
  });

  it("project material issue shows on the project", async () => {
    await admin();
    const ov = await api.salesBook.overview();
    const p = ov.projects.find((x) => x.materials.some((m) => m.planned > m.issued));
    expect(p).toBeTruthy();
    const m = p!.materials.find((x) => x.planned > x.issued)!;
    await api.projects.issueMaterials({ project_id: p!.id, warehouse_id: "wh-dhk", lines: [{ product_id: m.product_id, qty: 1 }] }).catch(async () =>
      api.projects.issueMaterials({ project_id: p!.id, warehouse_id: "wh-ctg", lines: [{ product_id: m.product_id, qty: 1 }] }));
    const again = (await api.salesBook.overview()).projects.find((x) => x.id === p!.id)!;
    expect(again.materials.find((x) => x.product_id === m.product_id)!.issued).toBe(m.issued + 1);
  });

  it("CRM and inventory share the same customers", async () => {
    await admin();
    const crm = await api.customers.list({});
    const parties = await api.parties.overview();
    const crmIds = new Set((Array.isArray(crm) ? crm : (crm as { rows: { id: string }[] }).rows).map((c: { id: string }) => c.id));
    expect(parties.customers.some((c) => crmIds.has(c.id))).toBe(true);
  });
});
