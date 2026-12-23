import { beforeEach, describe, expect, it } from "vitest";
import { reset, _clearCache } from "./db";
import { api } from "../index";
import { canAccessPath, homeFor, visibleModules, type SectionKey } from "@/lib/rules/roles";

const PASSWORD = "Secret@123";
const asAdmin = () => api.auth.login({ email: "admin@smartwater.demo", password: "Demo@1234" });
const create = (email: string, sections: SectionKey[], extra: Record<string, unknown> = {}) =>
  api.users.invite({ full_name: "Rahim Uddin", email, roles: [], sections, password: PASSWORD, branch_id: "br-dhk", warehouse_id: "wh-dhk", ...extra });
const signIn = (email: string) => api.auth.login({ email, password: PASSWORD });

describe("per-user section access", () => {
  beforeEach(async () => { localStorage.clear(); _clearCache(); reset(); await asAdmin(); });

  it("a Sales Executive given only POS sees only POS, signing in with a user ID", async () => {
    const made = await create("rahim01", ["pos"], { designation: "Sales Executive" });
    expect(made.temp_password).toBe("");
    const r = await signIn("rahim01");
    expect(r.user.designation).toBe("Sales Executive");
    expect(r.roles).toEqual(["cashier"]);
    expect(visibleModules(r.roles, r.access)).toEqual(["inventory"]);
    expect(homeFor(r.roles, r.access)).toBe("/admin/inventory/pos");
    for (const p of ["/admin", "/admin/crm/leads", "/admin/inventory", "/admin/accounts", "/admin/settings/users"]) expect(canAccessPath(r.roles, p, r.access)).toBe(false);
    await expect(api.leads.list({})).rejects.toThrow(/access/i);
    await expect(api.products.list({})).rejects.toThrow(/access/i);
    await expect(api.users.list()).rejects.toThrow(/access/i);
    expect(await api.pos.meta()).toBeTruthy();
  });

  it.each([
    ["crm", "/admin", "crm"],
    ["projects", "/admin", "crm"],
    ["inventory", "/admin/inventory", "inventory"],
    ["procurement", "/admin/procurement", "procurement"],
    ["accounts", "/admin/accounts", "accounts"],
  ] as const)("%s alone opens only its own section", async (section, home, mod) => {
    await create(`user.${section}`, [section]);
    const r = await signIn(`user.${section}`);
    expect(homeFor(r.roles, r.access)).toBe(home);
    expect(visibleModules(r.roles, r.access)).toEqual([mod]);
    expect(canAccessPath(r.roles, "/admin/settings/users", r.access)).toBe(false);
    expect(canAccessPath(r.roles, "/admin/inventory/pos", r.access)).toBe(false);
  });

  it("CRM and Projects can pick products without opening Inventory", async () => {
    for (const section of ["crm", "projects"] as const) {
      await asAdmin();
      await create(`pick.${section}`, [section]);
      const r = await signIn(`pick.${section}`);
      expect((await api.products.list({})).length).toBeGreaterThan(0);
      expect(canAccessPath(r.roles, "/admin/inventory/products", r.access)).toBe(false);
      await expect(api.stock.levels({})).rejects.toThrow(/access/i);
    }
  });

  it("editing the ticks changes what the user can open", async () => {
    const { user } = await create("karim", ["pos"]);
    await api.users.update({ id: user.id, patch: { roles: [], sections: ["accounts"] } as never });
    const r = await signIn("karim");
    expect(visibleModules(r.roles, r.access)).toEqual(["accounts"]);
    await expect(api.pos.meta()).rejects.toThrow(/access/i);
  });

  it("rejects a taken ID, a short password, no sections, and removing your own admin access", async () => {
    await create("rahim01", ["pos"]);
    await expect(create("RAHIM01", ["pos"])).rejects.toThrow(/taken/i);
    await expect(create("short", ["pos"], { password: "123" })).rejects.toThrow(/8 characters/i);
    await expect(create("empty", [])).rejects.toThrow(/at least one section/i);
    await expect(create("bad id", ["pos"])).rejects.toThrow(/user ID/i);
    await expect(api.users.update({ id: "u-admin", patch: { roles: [], sections: ["pos"] } as never })).rejects.toThrow(/your own admin/i);
  });
});
