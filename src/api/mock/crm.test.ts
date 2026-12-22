import { describe, it, expect, beforeEach } from "vitest";
import { reset } from "./db";
import { auth } from "./auth";
import { inquiries } from "./inquiries";
import { crm, leads, customers, tasks } from "./crm";
import { canAccessPath } from "@/lib/rules/roles";

const as = (email: string) => auth.login({ email, password: "Demo@1234" });

describe("CRM leads, customers, dashboard", () => {
  beforeEach(() => { reset(); });

  it("seeds the 11 open pipeline leads", async () => {
    await as("admin@smartwater.demo");
    const r = await leads.list();
    expect(r.rows.filter((l) => !["Won", "Lost"].includes(l.stage)).length).toBe(11);
    expect(r.columns.find((c) => c.stage === "New")!.count).toBe(3);
  });

  it("website inquiry shows in the New column", async () => {
    await inquiries.submit({ name: "Web visitor", company: "Water Factory", phone: "01912345678", email: "a@b.com", interest: "RO", message: "Need a plant", type: "contact" });
    await as("admin@smartwater.demo");
    const r = await leads.list();
    const l = r.rows.find((x) => x.company === "Water Factory");
    expect(l?.stage).toBe("New");
    expect(l?.source).toBe("Website");
  });

  it("dragging a lead changes stage and KPIs", async () => {
    await as("admin@smartwater.demo");
    const before = await crm.dashboard();
    await leads.moveStage({ id: "ld-palm", stage: "Won" });
    const after = await crm.dashboard();
    expect(after.kpi.won).toBe(before.kpi.won + 1);
    expect(after.kpi.pipeline_value).toBe(before.kpi.pipeline_value - 3100000);
    await expect(leads.moveStage({ id: "ld-delta", stage: "Lost" })).rejects.toThrow("lost");
    await leads.moveStage({ id: "ld-delta", stage: "Lost", lost_reason: "Price" });
    expect((await leads.list()).kpi.lost).toBe(4);
  });

  it("sales executive sees only own leads and customers", async () => {
    await as("sales.exec@smartwater.demo");
    const r = await leads.list();
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.every((l) => l.owner_id === "u-se")).toBe(true);
    await expect(leads.get({ id: "ld-greenfield" })).rejects.toThrow();
    const c = await customers.list();
    expect(c.rows.some((x) => x.name.startsWith("Greenfield"))).toBe(false);
  });

  it("accounts cannot open Leads", async () => {
    expect(canAccessPath(["accounts"], "/admin/crm/leads")).toBe(false);
    expect(canAccessPath(["accounts"], "/admin/crm/customers")).toBe(true);
    await as("accounts@smartwater.demo");
    await expect(leads.list()).rejects.toThrow();
  });

  it("new lead gets a Call within 24h task", async () => {
    await as("sales.manager@smartwater.demo");
    const { id } = await leads.create({ company: "Test Mill", phone: "01711111111", branch: "Chattogram" });
    const t = (await tasks.list()).concat(); // manager sees all
    expect(t.some((x) => x.lead_id === id && x.title.startsWith("Call within 24h"))).toBe(true);
  });

  it("generateReminders is idempotent", async () => {
    await as("admin@smartwater.demo");
    const a = await crm.generateReminders();
    const b = await crm.generateReminders();
    expect(a.created).toBeGreaterThan(0);
    expect(b.created).toBe(0);
  });

  it("Customer 360 for Greenfield", async () => {
    await as("admin@smartwater.demo");
    const g = await customers.get({ id: "cus-greenfield" });
    expect(g.contacts.map((c) => c.name)).toEqual(["Mr. Rahman", "Ms. Parveen", "Mr. Anwar"]);
    expect(g.next_service?.days).toBe(9);
    expect(g.open_quotes).toBe(1);
    expect(g.equipment.find((e) => e.id === "eq-2")!.status.label).toBe("Due");
  });
});
