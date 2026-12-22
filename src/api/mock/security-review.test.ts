// Prompt 12 security review: probe every read function of `api` per role (mock checks only).
import { describe, it, expect, beforeEach } from "vitest";
import { api } from "@/api";
import { auth } from "./auth";
import { reset } from "./db";

const READ = /^(list|get|overview|dashboard|summary|board|week|all|history|today|held)$/;
const COST = /^(purchase_price|landed_cost|cost|unit_cost|avg_cost|cost_price|profit|margin|margin_pct|gross_profit|stock_cost|cogs)$/i;
const PUBLIC_NS = new Set(["catalog", "publicProjects", "publicCollections", "sitemap", "auth", "media"]);

type Fn = (i?: unknown) => Promise<unknown>;
function reads() {
  const out: { name: string; fn: Fn }[] = [];
  for (const [ns, obj] of Object.entries(api)) {
    if (!obj || typeof obj !== "object") continue;
    for (const [k, v] of Object.entries(obj)) if (typeof v === "function" && READ.test(k)) out.push({ name: `${ns}.${k}`, fn: v as Fn });
  }
  return out;
}
function costKeys(v: unknown, path = "", found: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => costKeys(x, path, found));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (COST.test(k) && x != null) found.push(`${path}.${k}`); costKeys(x, `${path}.${k}`, found); }
  return found;
}
const login = (email: string) => auth.login({ email, password: "Demo@1234" });

describe("security review", { timeout: 120000 }, () => {
  beforeEach(() => { reset(); });

  it("cashier never receives cost, profit or margin from any read", async () => {
    await login("cashier@smartwater.demo");
    const leaks: string[] = [];
    for (const r of reads()) { try { leaks.push(...costKeys(await r.fn({}), r.name)); } catch { /* denied */ } }
    expect(leaks).toEqual([]);
  });

  it("sales executive sees no cost data", async () => {
    await login("sales.exec@smartwater.demo");
    const leaks: string[] = [];
    for (const r of reads()) { try { leaks.push(...costKeys(await r.fn({}), r.name)); } catch { /* denied */ } }
    expect(leaks).toEqual([]);
  });

  it("accounts cannot open leads", async () => {
    await login("accounts@smartwater.demo");
    await expect(api.leads.list({})).rejects.toThrow();
  });

  it("content editor cannot read CRM or inventory data", async () => {
    await login("editor@smartwater.demo");
    await expect(api.leads.list({})).rejects.toThrow();
    await expect(api.products.list({})).rejects.toThrow();
    await expect(api.customers.list({})).rejects.toThrow();
  });

  it("anonymous visitors can only use public functions", async () => {
    await auth.logout();
    const open: string[] = [];
    for (const r of reads()) {
      if (PUBLIC_NS.has(r.name.split(".")[0]!) || r.name === "cms.get" || r.name === "settings.get") continue;
      try { await r.fn({}); open.push(r.name); } catch { /* denied */ }
    }
    expect(open).toEqual([]);
  });
});
