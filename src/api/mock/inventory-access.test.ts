import { describe, it, expect, beforeEach } from "vitest";
import { api } from "@/api";
import { auth } from "./auth";
import { reset } from "./db";
import { canAccessPath } from "@/lib/rules/roles";
import type { AppRole } from "@/api/types";

const EMAIL: Record<string, string> = { admin: "admin@smartwater.demo", store_manager: "store@smartwater.demo", cashier: "cashier@smartwater.demo", sales_manager: "sales.manager@smartwater.demo", sales_executive: "sales.exec@smartwater.demo" };
const as = (r: string) => auth.login({ email: EMAIL[r]!, password: "Demo@1234" });

// Expected access per role: [dashboard, sales, parties, reports, settings]
const MATRIX: Record<string, boolean[]> = {
  admin: [true, true, true, true, true],
  store_manager: [true, true, true, true, false],
  sales_manager: [true, true, true, false, false],
  sales_executive: [false, false, false, false, false],
  cashier: [false, false, false, false, false],
};
const PATHS = ["/admin/inventory", "/admin/inventory/sales", "/admin/inventory/parties", "/admin/inventory/reports", "/admin/inventory/settings"];
const CALLS = [() => api.inventory.dashboard(), () => api.salesBook.overview(), () => api.parties.overview(), () => api.reports.summary({ days: 30 }), () => api.invSettings.get()];

describe("Prompt 9 screen access", () => {
  beforeEach(() => { reset(); });
  for (const [role, want] of Object.entries(MATRIX)) {
    it(`${role}: pages and data agree`, async () => {
      await as(role);
      for (let i = 0; i < PATHS.length; i++) {
        expect(canAccessPath([role as AppRole], PATHS[i]!), PATHS[i]).toBe(want[i]);
        if (want[i]) await expect(CALLS[i]!()).resolves.toBeTruthy();
        else await expect(CALLS[i]!()).rejects.toThrow();
      }
    });
  }
  it("cashier lands on POS only", () => {
    expect(canAccessPath(["cashier"], "/admin/inventory/pos")).toBe(true);
  });
  it("sales manager sees no cost or profit on the dashboard", async () => {
    await as("sales_manager");
    const d = await api.inventory.dashboard();
    expect("stock_cost" in d).toBe(false);
    expect("profit_30" in d).toBe(false);
  });
  it("store manager cannot receive customer payments", async () => {
    await as("store_manager");
    const p = await api.parties.overview();
    expect(p.can_receive).toBe(false);
    await expect(api.parties.receivePayment({ customer_id: p.customers[0]!.id, amount: 1, method: "Cash" })).rejects.toThrow();
  });
});
