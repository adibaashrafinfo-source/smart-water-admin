import { describe, it, expect, beforeEach } from "vitest";
import { api } from "@/api";
import { auth } from "./auth";
import { reset } from "./db";

const as = (email: string) => auth.login({ email, password: "Demo@1234" });

describe("Prompt 11 quotations and projects", () => {
  beforeEach(() => { reset(); });

  it("QT-2026-0148 v2 totals BDT 30,43,705", async () => {
    await as("sales.manager@smartwater.demo");
    const q = await api.quotations.get({ id: "cq-0148-2" });
    expect(q.number).toBe("QT-2026-0148");
    expect(q.version).toBe(2);
    expect(q.totals.subtotal).toBe(2786000);
    expect(q.totals.discount).toBe(139300);
    expect(q.totals.vat).toBe(397005);
    expect(q.totals.total).toBe(3043705);
  });

  it("discount above 5% waits for manager approval, then can be sent", async () => {
    await as("sales.exec@smartwater.demo");
    const { id } = await api.quotations.create({ customer_id: "cus-palmgarden", lines: [{ name: "Test item", qty: 1, price: 100000 }] });
    await api.quotations.save({ id, patch: { discount_pct: 8 } });
    expect((await api.quotations.send({ id })).status).toBe("awaiting_approval");
    await expect(api.quotations.approveDiscount({ id })).rejects.toThrow();
    await as("sales.manager@smartwater.demo");
    await api.quotations.approveDiscount({ id });
    expect((await api.quotations.send({ id })).status).toBe("sent");
  });

  it("approved quotation becomes a project with 7 stages and 3 milestones", async () => {
    await as("sales.manager@smartwater.demo");
    await api.quotations.decide({ id: "cq-0148-2", outcome: "Approved" });
    const r = await api.quotations.toProject({ id: "cq-0148-2" });
    expect(r.stages).toBe(7);
    expect(r.milestones).toBe(3);
    const p = await api.projects.get({ id: r.id });
    expect(p.steps).toHaveLength(7);
    expect(p.milestones.reduce((a, m) => a + m.amount, 0)).toBe(3043705);
  });

  it("new version keeps the number and supersedes the old one", async () => {
    await as("sales.manager@smartwater.demo");
    const v = await api.quotations.newVersion({ id: "cq-0148-2" });
    const q = await api.quotations.get({ id: v.id });
    expect(q.number).toBe("QT-2026-0148");
    expect(q.version).toBe(3);
    expect(q.totals.total).toBe(3043705);
  });

  it("only accounts or admin mark milestones received", async () => {
    await as("sales.manager@smartwater.demo");
    const p = await api.projects.get({ id: "prj-0031" });
    const pending = p.milestones.find((m) => m.status === "Pending")!;
    await expect(api.projects.markReceived({ id: "prj-0031", milestone_id: pending.id })).rejects.toThrow();
    await as("accounts@smartwater.demo");
    await api.projects.markReceived({ id: "prj-0031", milestone_id: pending.id });
    // The Accounts Manager role only sees Accounts screens, so check the result as admin.
    await as("admin@smartwater.demo");
    expect((await api.projects.get({ id: "prj-0031" })).payment).toBe("2 of 3 received");
  });

  it("public link records the first open", async () => {
    await as("sales.manager@smartwater.demo");
    const { id } = await api.quotations.create({ customer_id: "cus-citycare", lines: [{ name: "UV lamp", qty: 1, price: 3900 }] });
    const s = await api.quotations.send({ id });
    await auth.logout();
    const v = await api.quotations.publicView({ token: s.status === "sent" ? s.token : "" });
    expect(v.totals.total).toBe(4485);
    expect(v).not.toHaveProperty("owner_id");
  });
});
