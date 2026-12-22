import { describe, expect, it } from "vitest";
import { quotationTotals, needsDiscountApproval, recommendSystems, milestonesFromTerms, projectProgress, isDelayed, consumableDue, mergeTemplate, surveyProgress, PROJECT_STAGES } from "./quotes";

const QT148 = [{ qty: 1, price: 1850000 }, { qty: 6, price: 62000 }, { qty: 3, price: 48000 }, { qty: 2, price: 55000 }, { qty: 1, price: 85000 }, { qty: 1, price: 225000 }];

describe("quotationTotals", () => {
  it("QT-2026-0148 v2 totals 30,43,705", () => {
    const t = quotationTotals(QT148, 5, 15);
    expect(t.subtotal).toBe(2786000);
    expect(t.discount).toBe(139300);
    expect(t.vat).toBe(397005);
    expect(t.total).toBe(3043705);
  });
});

describe("discount approval", () => {
  it("5% is allowed, above 5% needs approval", () => {
    expect(needsDiscountApproval(5)).toBe(false);
    expect(needsDiscountApproval(5.5)).toBe(true);
  });
});

describe("recommendSystems", () => {
  it("iron 2.4 and TDS 1150 → IRP, RO and dosing", () => {
    expect(recommendSystems({ iron: 2.4, tds: 1150, capacity: "10 m³/hr" })).toEqual(["Iron Removal Plant", "RO plant 10 m³/hr", "Dosing system"]);
  });
  it("seawater → SWRO; effluent → ETP/STP", () => {
    expect(recommendSystems({ source: "Seawater", tds: 35000 })).toContain("SWRO plant");
    expect(recommendSystems({ application: "Effluent / sewage" })).toEqual(["ETP / STP"]);
  });
});

describe("projects", () => {
  it("has 7 stages and 3 milestones from standard terms", () => {
    expect(PROJECT_STAGES).toHaveLength(7);
    const m = milestonesFromTerms("50% advance, 40% on delivery, 10% after commissioning", 3043705);
    expect(m.map((x) => x.pct)).toEqual([50, 40, 10]);
    expect(m.reduce((a, x) => a + x.amount, 0)).toBe(3043705);
  });
  it("procurement is 29% done; delayed when delivery passed before installation", () => {
    expect(projectProgress("Procurement")).toBe(29);
    expect(isDelayed("Delivery", "2026-01-01", new Date("2026-02-01"))).toBe(true);
    expect(isDelayed("Installation", "2026-01-01", new Date("2026-02-01"))).toBe(false);
  });
});

describe("service and templates", () => {
  it("due = last changed + interval", () => {
    expect(consumableDue("2026-01-15T00:00:00.000Z", 12).slice(0, 7)).toBe("2027-01");
  });
  it("merges fields", () => {
    expect(mergeTemplate("Dear {customer}, {quotation_no} is ready", { customer: "Greenfield", quotation_no: "QT-2026-0148" })).toBe("Dear Greenfield, QT-2026-0148 is ready");
  });
  it("survey progress counts four sections", () => {
    const p = surveyProgress({ customer_id: "c", address: "a", visit_on: "d", engineer_id: "e", water_source: "Deep tube-well", tds: 1150, iron: 2.4, ph: 7, application: "Drinking water", capacity: "10", photos: [1, 2] });
    expect(p.done).toBe(3);
    expect(p.items[3]!.note).toBe("1 more");
  });
});
