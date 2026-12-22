import { describe, it, expect } from "vitest";
import { agingSummary, agingBucket, salesSummary, deadStock, returnRate, marginPct } from "./reports";

const NOW = new Date("2026-11-01T12:00:00Z");
const ago = (d: number) => new Date(NOW.getTime() - d * 86400000).toISOString();

describe("report rules", () => {
  it("dues fall into 0-30, 31-60, 61-90 and over-90 buckets", () => {
    expect(agingBucket(30)).toBe("0 to 30 days");
    expect(agingBucket(31)).toBe("31 to 60 days");
    expect(agingBucket(90)).toBe("61 to 90 days");
    expect(agingBucket(91)).toBe("Over 90 days");
    const r = agingSummary([{ date: ago(1), balance: 50000 }, { date: ago(45), balance: 38600 }, { date: ago(120), balance: 10000 }, { date: ago(10), balance: 0 }], NOW);
    expect(r.map((x) => x.amount)).toEqual([50000, 38600, 0, 10000]);
  });
  it("top products and margin use sales before VAT minus landed cost", () => {
    const s = salesSummary([
      { product_id: "m", name: '8" RO membrane', category: "Membranes", qty: 11, sales: 520000, cost: 423500 },
      { product_id: "r", name: "Cation resin 25 L", category: "Media, resin", qty: 50, sales: 410000, cost: 310000 },
    ]);
    expect(s.top[0]).toMatchObject({ name: '8" RO membrane', profit: 96500, margin: 18.6 });
    expect(s.top[1]).toMatchObject({ profit: 100000, margin: 24.4 });
    expect(s.profit).toBe(196500);
    expect(marginPct(0, 0)).toBe(0);
  });
  it("dead stock: on hand with no sale in 90 days", () => {
    const d = deadStock([{ on_hand: 3, value: 30000, last_sale: ago(100) }, { on_hand: 2, value: 5000, last_sale: ago(10) }, { on_hand: 4, value: 8000 }, { on_hand: 0, value: 0 }], NOW);
    expect(d.count).toBe(2);
    expect(d.value).toBe(38000);
  });
  it("return rate is returns over sales", () => {
    expect(returnRate(40000, 3840000)).toBe(1);
  });
});
