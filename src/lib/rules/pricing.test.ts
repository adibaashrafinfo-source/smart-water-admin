import { describe, it, expect } from "vitest";
import { marginPct, profitPerUnit, landedPurchasePrice, stockStatus, raisePrice, importRowErrors, isLowMargin } from "./pricing";

describe("pricing rules", () => {
  it("8\" RO membrane margins match the design", () => {
    expect(landedPurchasePrice(36000, 2500)).toBe(38500);
    expect(marginPct(48000, 38500)).toBe(19.8);
    expect(marginPct(45000, 38500)).toBe(14.4);
    expect(marginPct(43500, 38500)).toBe(11.5);
    expect(profitPerUnit(48000, 38500)).toBe(9500);
  });
  it("margin below 15% is low", () => {
    expect(isLowMargin(14.4)).toBe(true);
    expect(isLowMargin(19.8)).toBe(false);
  });
  it("stock status thresholds", () => {
    expect(stockStatus(24, 8)).toBe("Healthy");
    expect(stockStatus(9, 15)).toBe("Low");
    expect(stockStatus(7, 20)).toBe("Reorder now");
    expect(stockStatus(0, 5)).toBe("Out of stock");
  });
  it("bulk raise by percent or BDT", () => {
    expect(raisePrice(3200, "percent", 5)).toBe(3360);
    expect(raisePrice(3200, "amount", 150)).toBe(3350);
  });
  it("import validation", () => {
    expect(importRowErrors({ sku: "X-1", name: "A", retail: "100" }, [], [])).toEqual([]);
    expect(importRowErrors({ sku: "PAC-25", name: "A", retail: "100" }, ["PAC-25"], [])).toContain("SKU already exists");
    expect(importRowErrors({ sku: "X", name: "", retail: "abc" }, [], []).length).toBe(2);
  });
});
