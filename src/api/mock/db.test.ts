import { beforeEach, describe, expect, it } from "vitest";
import { _clearCache, load, reset, transaction } from "./db";
import { auth } from "./auth";
import { DEMO_PASSWORD } from "@/lib/rules/roles";

describe("MockDB", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    _clearCache();
    reset();
  });

  it("seeds the 8 demo users, one per role", () => {
    const db = load();
    expect(db.users).toHaveLength(8);
    expect(new Set(db.users.flatMap((u) => u.roles)).size).toBe(8);
  });

  it("transaction is all or nothing", () => {
    const before = load().users.length;
    expect(() =>
      transaction((d) => {
        d.users.pop();
        throw new Error("boom");
      }),
    ).toThrow();
    expect(load().users.length).toBe(before);
  });

  it("logs in with the demo password and rejects a wrong one", async () => {
    const ok = await auth.login({ email: "cashier@smartwater.demo", password: DEMO_PASSWORD });
    expect(ok.roles).toEqual(["cashier"]);
    expect("password" in ok.user).toBe(false);
    await expect(auth.login({ email: "cashier@smartwater.demo", password: "nope" })).rejects.toThrow("not correct");
  });
});
