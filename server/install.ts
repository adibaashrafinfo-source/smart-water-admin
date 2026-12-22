// First start: create the first database content.
//   SEED_MODE=clean (default)  website content + settings + one administrator. No demo customers, products or sales.
//   SEED_MODE=demo             everything the browser demo has, with the demo accounts (password Demo@1234).
import { buildSeed } from "../src/api/mock/db";
import { getServerCache, setServerCache } from "../src/api/mock/db";
import type { MockDBShape, MockUser } from "../src/api/mock/model";
import { api } from "../src/api";
import { config } from "./config";
import { hashPassword } from "./passwords";
import { requestContext, type DbRuntime } from "./db-runtime";

/** Calling these once makes every module create its own starting data (the mock modules seed lazily). */
const WARM_UP: Array<[string, string, unknown?]> = [
  ["cms", "listPages"], ["catalog", "categories"], ["inventory", "dashboard"], ["products", "list"], ["stock", "levels"],
  ["purchases", "list"], ["suppliers", "list"], ["pos", "heldList"], ["salesBook", "overview"], ["parties", "overview"],
  ["crm", "dashboard"], ["leads", "list"], ["customers", "list"], ["tasks", "list"], ["quotations", "list"], ["projects", "list"],
  ["surveys", "list"], ["service", "overview"], ["invSettings", "get"], ["reports", "crm"], ["inquiries", "list"],
  ["collections", "list", { collection: "cms_brands" }], ["collections", "list", { collection: "cms_catalog_items" }], ["employees", "list"], ["accounts", "overview"], ["procurement", "overview"],
  ["collections", "list", { collection: "cms_projects" }], ["collections", "list", { collection: "cms_industries" }],
];

/** Business collections that hold the demo company's own records. Emptied in clean mode. */
const BUSINESS_COLLECTIONS = [
  "suppliers", "products", "product_prices", "product_costs", "stock_movements", "stock_transfers", "stock_lots", "purchase_orders",
  "supplier_payments", "sales_invoices", "sale_payments", "held_bills", "sale_docs", "sales_orders", "quotations", "projects",
  "crm_leads", "crm_tasks", "crm_activities", "crm_profiles", "crm_contacts", "crm_equipment", "crm_amc", "crm_docs", "crm_quotes",
  "crm_quotations", "crm_surveys", "crm_tickets", "hr_employees", "hr_payroll", "hr_advances", "acc_expenses", "proc_requests", "proc_shipments", "notifications", "website_inquiries", "inquiry_media", "product_media",
];

export function adminConfigError(): string | null {
  if (!config.admin.email || !/^\S+@\S+\.\S+$/.test(config.admin.email)) return "Set ADMIN_EMAIL to the administrator's email address.";
  if (config.admin.password.length < 8) return "Set ADMIN_PASSWORD (at least 8 characters).";
  return null;
}

export async function buildInitialDatabase(): Promise<MockDBShape> {
  setServerCache(buildSeed(), () => undefined);
  await requestContext.run({ userId: "u-admin", remember: false, ip: "install", userAgent: "install" }, async () => {
    for (const [group, fn, input] of WARM_UP) {
      const target = (api as unknown as Record<string, Record<string, (i?: unknown) => Promise<unknown>>>)[group]?.[fn];
      if (!target) throw new Error(`Install warm-up: api.${group}.${fn} is missing`);
      await target(input ?? {});
    }
  });
  const db = getServerCache() as unknown as Record<string, unknown> & MockDBShape;
  const now = new Date().toISOString();

  if (config.seedMode === "clean") {
    for (const key of BUSINESS_COLLECTIONS) if (key in db) db[key] = [];
    db["customers"] = ((db["customers"] as Array<{ is_walk_in?: boolean }>) ?? []).filter((c) => c.is_walk_in);
    db.counters = {};
    const admin: MockUser = {
      id: "u-admin", email: config.admin.email.toLowerCase(), full_name: config.admin.name || "Administrator", roles: ["admin"],
      branch_id: "br-dhk", warehouse_id: "wh-dhk", password: await hashPassword(config.admin.password), is_active: true, created_at: now,
    };
    db.users = [admin];
    db.audit_log = [{ id: "al-install", actor_id: admin.id, actor_name: admin.full_name, action: "install", entity: "system", summary: "System installed (clean data)", created_at: now }];
  } else {
    // Demo: keep every record, but store hashed passwords. If ADMIN_EMAIL is set, add that administrator too.
    const hash = await hashPassword("Demo@1234");
    db.users = db.users.map((u) => ({ ...u, password: hash }));
    if (config.admin.email && config.admin.password.length >= 8) {
      db.users.push({ id: "u-owner", email: config.admin.email.toLowerCase(), full_name: config.admin.name || "Administrator", roles: ["admin"], branch_id: "br-dhk", warehouse_id: "wh-dhk", password: await hashPassword(config.admin.password), is_active: true, created_at: now });
    }
  }
  return db;
}

export async function installIfNeeded(runtime: DbRuntime): Promise<"installed" | "existing" | "needs_admin"> {
  await runtime.store.ensureSchema();
  if (await runtime.store.isInstalled()) return "existing";
  if (config.seedMode === "clean") {
    const err = adminConfigError();
    if (err) { console.error(`[install] ${err}`); return "needs_admin"; }
  }
  console.log(`[install] first start: creating website content (${config.seedMode} mode)...`);
  const db = await buildInitialDatabase();
  await runtime.replaceAll(db);
  console.log("[install] done.");
  return "installed";
}
