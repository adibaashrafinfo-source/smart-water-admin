import { describe, it, expect } from "vitest";
import { followupChip, pipeline, validateMove, equipmentStatus, greeting, lakhCr, topReason, needsReminder } from "./crm";

const now = new Date(2026, 10, 9, 10, 0);
const iso = (d: number) => new Date(2026, 10, 9 + d, 12).toISOString();

describe("CRM rules", () => {
  it("follow-up chips", () => {
    expect(followupChip(iso(-1), now)).toEqual({ text: "Overdue", tone: "red" });
    expect(followupChip(iso(0), now).text).toBe("Call today");
    expect(followupChip(iso(1), now).text).toBe("Tomorrow");
    expect(followupChip(iso(2), now, "Visit Wed")).toEqual({ text: "Visit Wed", tone: "warn" });
  });
  it("pipeline counts only open stages in value", () => {
    const p = pipeline([{ stage: "New", expected_value: 1800000 }, { stage: "Won", expected_value: 5000000 }, { stage: "Negotiation", expected_value: 7400000 }]);
    expect(p.open_count).toBe(2);
    expect(p.open_value).toBe(9200000);
    expect(p.columns.find((c) => c.stage === "Won")!.count).toBe(1);
  });
  it("lost needs a reason", () => {
    expect(validateMove("Lost")).not.toBeNull();
    expect(validateMove("Lost", "Price")).toBeNull();
    expect(validateMove("Contacted")).toBeNull();
    expect(validateMove("Maybe")).not.toBeNull();
  });
  it("equipment due within 14 days", () => {
    expect(equipmentStatus(iso(9), now)).toEqual({ label: "Due", days: 9 });
    expect(equipmentStatus(iso(40), now).label).toBe("Planned");
    expect(equipmentStatus(undefined, now).label).toBe("OK");
  });
  it("reminder window is 30 days", () => {
    expect(needsReminder(iso(30), now)).toBe(true);
    expect(needsReminder(iso(31), now)).toBe(false);
  });
  it("greeting, money, top reason", () => {
    expect(greeting(9)).toBe("Good morning");
    expect(greeting(18)).toBe("Good evening");
    expect(lakhCr(1800000)).toBe("18 L");
    expect(lakhCr(12000000)).toBe("1.2 Cr");
    expect(lakhCr(68000000)).toBe("6.8 Cr");
    expect(topReason(["Price", "Budget", "Price"])).toBe("Price");
  });
});
