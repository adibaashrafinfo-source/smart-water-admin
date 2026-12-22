import { describe, expect, it } from "vitest";
import { etaFlag, lcFlag, nextStage, poNeedsApproval, poStatusForStage, shipmentCostTotal, toPoCharges } from "./procurement";

const now = new Date("2026-11-20T10:00:00");

describe("procurement rules", () => {
  it("a PO needs approval only above the limit", () => {
    expect(poNeedsApproval(50000)).toBe(false);
    expect(poNeedsApproval(50000.01)).toBe(true);
    expect(poNeedsApproval(120000, 200000)).toBe(false);
  });

  it("stages move one step at a time and stop at Delivered", () => {
    expect(nextStage("LC opened")).toBe("Shipped");
    expect(nextStage("Released")).toBe("Delivered");
    expect(nextStage("Delivered")).toBeNull();
  });

  it("ETA flags: done, late, soon, ok", () => {
    expect(etaFlag({ stage: "Delivered", eta: "2026-01-01" }, now).flag).toBe("done");
    expect(etaFlag({ stage: "Shipped", eta: "2026-11-19" }, now)).toEqual({ flag: "late", days: -1 });
    expect(etaFlag({ stage: "Shipped", eta: "2026-11-25" }, now).flag).toBe("soon");
    expect(etaFlag({ stage: "Shipped", eta: "2026-12-30" }, now).flag).toBe("ok");
    expect(etaFlag({ stage: "Shipped" }, now).flag).toBe("ok");
  });

  it("LC warning only while the goods have not shipped", () => {
    expect(lcFlag({ stage: "LC opened", lc_expiry: "2026-11-30" }, now).flag).toBe("warn");
    expect(lcFlag({ stage: "LC opened", lc_expiry: "2026-11-19" }, now).flag).toBe("expired");
    expect(lcFlag({ stage: "LC opened", lc_expiry: "2027-03-01" }, now).flag).toBe("ok");
    expect(lcFlag({ stage: "Shipped", lc_expiry: "2026-11-21" }, now).flag).toBe("ok");
    expect(lcFlag({ stage: "LC opened" }, now).flag).toBe("none");
  });

  it("shipment costs add up and map to the landed-cost buckets", () => {
    const c = { freight: 50000, duty: 30000, vat_ait: 12000, cnf: 8000, transport: 3000, other: 1000 };
    expect(shipmentCostTotal(c)).toBe(104000);
    expect(toPoCharges(c)).toEqual({ freight: 50000, customs: 42000, cnf: 8000, other: 4000 });
  });

  it("PO status follows the shipment stage", () => {
    expect(poStatusForStage("Shipped")).toBe("Shipped");
    expect(poStatusForStage("Customs clearing")).toBe("At customs");
    expect(poStatusForStage("Delivered")).toBeNull();
  });
});
