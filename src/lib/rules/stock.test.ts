import { describe, it, expect } from "vitest";
import { landedCost, weightedAverageCost, stockCheck, countDifferences, receiptStatus, shortLakh } from "./stock";

describe("landedCost", () => {
  it("20 x 36,000 + 50,000 extra gives purchase price 38,500 and add-on 2,500", () => {
    const r = landedCost([{ qty: 20, supplier_price: 36000 }], { freight: 20000, customs: 22000, cnf: 8000 });
    expect(r.goods_value).toBe(720000);
    expect(r.extra).toBe(50000);
    expect(r.total).toBe(770000);
    expect(r.lines[0]!.addon).toBe(2500);
    expect(r.lines[0]!.purchase_price).toBe(38500);
    expect(r.lines[0]!.total).toBe(770000);
  });
  it("spreads by value or by quantity", () => {
    const lines = [{ qty: 10, supplier_price: 300 }, { qty: 10, supplier_price: 100 }];
    expect(landedCost(lines, { freight: 400 }, "value").lines.map((l) => l.addon)).toEqual([30, 10]);
    expect(landedCost(lines, { freight: 400 }, "quantity").lines.map((l) => l.addon)).toEqual([20, 20]);
  });
});

describe("weightedAverageCost", () => {
  it("averages old and new stock", () => {
    expect(weightedAverageCost(24, 38500, 20, 38500)).toBe(38500);
    expect(weightedAverageCost(10, 100, 10, 200)).toBe(150);
    expect(weightedAverageCost(0, 100, 5, 120)).toBe(120);
    expect(weightedAverageCost(-3, 100, 5, 120)).toBe(120);
  });
});

describe("stockCheck", () => {
  it("blocks stock below zero", () => {
    expect(stockCheck(5, -6)).toEqual({ ok: false, after: -1, short: 1 });
    expect(stockCheck(5, -5).ok).toBe(true);
    expect(stockCheck(5, -6, true).ok).toBe(true);
  });
  it("count sheet differences", () => {
    expect(countDifferences([{ product_id: "a", expected: 10, counted: 8 }, { product_id: "b", expected: 3, counted: 3 }, { product_id: "c", expected: 2, counted: null }]))
      .toEqual([{ product_id: "a", expected: 10, counted: 8, diff: -2 }]);
  });
});

describe("receiptStatus", () => {
  it("part, full and paid", () => {
    expect(receiptStatus([{ qty: 20, received_qty: 5 }], false)).toBe("Part received");
    expect(receiptStatus([{ qty: 20, received_qty: 20 }], false)).toBe("Received");
    expect(receiptStatus([{ qty: 20, received_qty: 20 }], true)).toBe("Received, paid");
  });
  it("short lakh", () => expect(shortLakh(4860000)).toBe("48.6 L"));
});
