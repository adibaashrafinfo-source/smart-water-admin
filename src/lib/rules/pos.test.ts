import { describe, it, expect } from "vitest";
import { posTotals, priceFloor, payStatus, paymentError } from "./pos";
import { forecastReorder } from "./forecast";
import { amountInWords } from "./money";

const SAMPLE = [
  { qty: 20, price: 260, cost: 180 },
  { qty: 4, price: 8200, cost: 6200 },
  { qty: 2, price: 3900, cost: 2800 },
  { qty: 1, price: 10200, cost: 7800 },
];

describe("POS rules", () => {
  it("sample bill: subtotal 56,000, discount 2,000, VAT 8,100, total 62,100, profit 12,200 (22.6%)", () => {
    const t = posTotals(SAMPLE, 2000, 15);
    expect(t).toMatchObject({ subtotal: 56000, discount: 2000, taxable: 54000, vat: 8100, total: 62100, profit: 12200, profit_pct: 22.6 });
  });
  it("cash 42,100 + bKash 20,000 pays the sample bill in full", () => {
    expect(payStatus(62100, 42100 + 20000)).toBe("PAID");
    expect(payStatus(62100, 20000)).toBe("PARTIAL");
    expect(payStatus(62100, 0)).toBe("DUE");
  });
  it("price floor blocks below minimum unless override allowed", () => {
    expect(priceFloor(200, 230, false).ok).toBe(false);
    expect(priceFloor(200, 230, true).ok).toBe(true);
    expect(priceFloor(230, 230, false).ok).toBe(true);
  });
  it("walk-in must pay in full; credit limit enforced", () => {
    expect(paymentError({ total: 1000, paid: 500, walkIn: true })).toMatch(/Walk-in/);
    expect(paymentError({ total: 1000, paid: 500, walkIn: false, creditLimit: 400 })).toMatch(/Credit limit/);
    expect(paymentError({ total: 1000, paid: 500, walkIn: false, creditLimit: 500 })).toBeNull();
    expect(paymentError({ total: 1000, paid: 1200, walkIn: true })).toMatch(/more than/);
  });
  it("amount in words for 62,100", () => {
    expect(amountInWords(62100).toLowerCase()).toContain("sixty-two thousand one hundred");
  });
});

describe("reorder forecast", () => {
  it("fast mover below lead time is High risk with a reorder quantity", () => {
    const r = forecastReorder({ onHand: 20, soldInWindow: 60, windowDays: 30, incoming: 0, leadTimeDays: 14, reorderLevel: 10 });
    expect(r.avg_daily).toBe(2);
    expect(r.stockout_in_days).toBe(10);
    expect(r.risk).toBe("High");
    expect(r.reorder_point).toBe(42);
    expect(r.recommended_qty).toBe(82);
  });
  it("nothing on hand or incoming is Out of stock", () => {
    expect(forecastReorder({ onHand: 0, soldInWindow: 0, windowDays: 30, incoming: 0, leadTimeDays: 7, reorderLevel: 5 })).toMatchObject({ risk: "Out of stock", recommended_qty: 10 });
  });
  it("plenty of stock is Low and recommends nothing", () => {
    expect(forecastReorder({ onHand: 300, soldInWindow: 30, windowDays: 30, incoming: 0, leadTimeDays: 7, reorderLevel: 20 })).toMatchObject({ risk: "Low", recommended_qty: 0 });
  });
});
