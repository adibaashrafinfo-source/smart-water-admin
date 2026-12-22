import { describe, expect, it } from "vitest";
import { amountInWords, formatBDT, formatDate, formatLakh } from "./money";
import { nextDocNumber } from "./numbering";
import { canAccessPath, canSeeCost, homeFor, visibleModules } from "./roles";

describe("money", () => {
  it("uses lakh grouping", () => {
    expect(formatLakh(186400)).toBe("1,86,400");
    expect(formatLakh(3043705)).toBe("30,43,705");
    expect(formatLakh(770000)).toBe("7,70,000");
    expect(formatLakh(999)).toBe("999");
    expect(formatBDT(62100)).toBe("BDT 62,100");
    expect(formatLakh(1250.5, 2)).toBe("1,250.50");
  });
  it("writes taka in words", () => {
    expect(amountInWords(62100)).toBe("Sixty-two thousand one hundred taka only");
    expect(amountInWords(3043705)).toBe("Thirty lakh forty-three thousand seven hundred five taka only");
    expect(amountInWords(12.5)).toBe("Twelve taka and fifty paisa only");
  });
  it("formats dates dd MMM yyyy", () => {
    expect(formatDate(new Date(2026, 10, 1))).toBe("01 Nov 2026");
  });
});

describe("numbering", () => {
  it("is gapless per kind and year", () => {
    const d = new Date(2026, 0, 5);
    const a = nextDocNumber("INV", {}, d);
    expect(a.number).toBe("INV-2026-0001");
    const b = nextDocNumber("INV", a.counters, d);
    expect(b.number).toBe("INV-2026-0002");
    expect(nextDocNumber("QT", b.counters, d).number).toBe("QT-2026-0001");
    expect(nextDocNumber("INV", b.counters, new Date(2027, 0, 1)).number).toBe("INV-2027-0001");
  });
});

describe("roles", () => {
  it("lets the sales manager open inquiries but not other CMS editors", () => {
    expect(canAccessPath(["sales_manager"], "/admin/cms/inquiries")).toBe(true);
    expect(canAccessPath(["sales_manager"], "/admin/cms/products")).toBe(false);
    expect(canAccessPath(["cashier"], "/admin/cms/inquiries")).toBe(false);
  });
  it("hides cost from cashier and sales executive", () => {
    expect(canSeeCost(["cashier"])).toBe(false);
    expect(canSeeCost(["sales_executive"])).toBe(false);
    expect(canSeeCost(["accounts"])).toBe(true);
    expect(canSeeCost(["admin"])).toBe(true);
  });
  it("lands each role on its home", () => {
    expect(homeFor(["cashier"])).toBe("/admin/inventory/pos");
    expect(homeFor(["content_editor"])).toBe("/admin/cms/pages");
    expect(homeFor(["sales_manager"])).toBe("/admin");
  });
  it("guards modules per PRD section 5", () => {
    expect(canAccessPath(["cashier"], "/admin")).toBe(false);
    expect(canAccessPath(["cashier"], "/admin/inventory/pos")).toBe(true);
    expect(canAccessPath(["store_manager"], "/admin/inventory/pos")).toBe(false);
    expect(canAccessPath(["content_editor"], "/admin/crm/leads")).toBe(false);
    expect(canAccessPath(["sales_executive"], "/admin/inventory/products")).toBe(true);
    expect(canAccessPath(["sales_executive"], "/admin/inventory/stock")).toBe(false);
    expect(canAccessPath(["sales_manager"], "/admin/settings/users")).toBe(false);
    expect(canAccessPath(["accounts"], "/admin/settings/audit-log")).toBe(true);
    expect(visibleModules(["content_editor"])).toEqual(["cms"]);
    expect(visibleModules(["admin"])).toEqual(["crm", "inventory", "procurement", "accounts", "cms", "settings"]);
  });
});
