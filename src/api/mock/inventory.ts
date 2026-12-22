// api.products.* — mock inventory catalogue. Cost fields are removed here (not in the UI) for roles that may not see cost.
import { load, save, transaction } from "./db";
import { ApiError, type MockDBShape } from "./model";
import { delay, requireRoles, requireUser } from "./util";
import { buildInventorySeed, type InventorySeed } from "./seed/inventory";
import type { InvProduct, InvMovement, ProductRow, ProductDetail, ProductInput, BulkPriceInput, BulkPriceRow } from "./inventory-model";
import type { AppRole, RolePermissions } from "../types";
import { hasAny } from "@/lib/rules/roles";
import { marginPct, stockStatus, raisePrice, importRowErrors, landedPurchasePrice, type ImportRow } from "@/lib/rules/pricing";
import { uid } from "./util";
import { applyStockSeed } from "./seed/stock";

export type InvDB = MockDBShape & InventorySeed;

const WRITE: AppRole[] = ["admin", "store_manager", "accounts"];
const NEVER_COST: AppRole[] = ["cashier", "sales_executive"];
/** Roles whose purchase-price visibility can be toggled in the "Who can see" panel. */
export const COST_TOGGLE_ROLES: AppRole[] = ["admin", "accounts", "store_manager", "cashier"];

/** Seed inventory collections into an existing MockDB (older demo data) once. */
export function ensureInventory(db: MockDBShape): InvDB {
  if (!Array.isArray(db["products"]) || !Array.isArray(db["product_costs"])) Object.assign(db, buildInventorySeed());
  if (!db.role_permissions.some((p) => p.resource === "purchase_price")) {
    for (const role of ["admin", "sales_manager", "sales_executive", "engineer", "accounts", "store_manager", "cashier", "content_editor"] as AppRole[])
      db.role_permissions.push({ role, resource: "purchase_price", level: ["admin", "accounts", "store_manager"].includes(role) ? "view" : "hidden" });
  }
  applyStockSeed(db);
  return db as InvDB;
}
export function inv(): InvDB {
  const db = load();
  const had = Array.isArray(db["products"]) && Array.isArray(db["purchase_orders"]) && db.role_permissions.some((p) => p.resource === "purchase_price");
  ensureInventory(db);
  if (!had) save(db);
  return db as InvDB;
}

/** Can these roles see purchase price, landed cost and margin? Cashier and sales executive never. */
export function costVisible(roles: readonly AppRole[], perms: readonly RolePermissions[]): boolean {
  if (hasAny(roles, NEVER_COST)) return false;
  return roles.some((r) => perms.some((p) => p.role === r && p.resource === "purchase_price" && p.level === "view"));
}

export function stockByProduct(moves: readonly InvMovement[]): Map<string, Record<string, number>> {
  const m = new Map<string, Record<string, number>>();
  for (const mv of moves) {
    const row = m.get(mv.product_id) ?? {};
    row[mv.warehouse_id] = (row[mv.warehouse_id] ?? 0) + mv.qty;
    m.set(mv.product_id, row);
  }
  return m;
}

function project(db: InvDB, p: InvProduct, showCost: boolean, stock: Map<string, Record<string, number>>): ProductRow {
  const prices: Record<string, number> = {};
  for (const pr of db.product_prices) if (pr.product_id === p.id) prices[pr.price_list] = pr.price;
  const st = stock.get(p.id) ?? {};
  const total = Object.values(st).reduce((a, b) => a + b, 0);
  const row: ProductRow = {
    id: p.id, sku: p.sku, name: p.name, category_id: p.category_id, category: db.inv_categories.find((c) => c.id === p.category_id)?.name ?? "—",
    brand_id: p.brand_id, brand: db.inv_brands.find((b) => b.id === p.brand_id)?.name ?? "—", unit: p.unit ?? "Piece", barcode: p.barcode,
    is_active: p.is_active !== false, show_on_website: !!p.show_on_website, prices, sale_price: prices["retail"] ?? 0, min_price: p.min_price, vat_rate: p.vat_rate,
    stock: st, stock_total: total, reorder_level: p.reorder_level ?? 0, status: stockStatus(total, p.reorder_level ?? 0),
  };
  if (showCost) {
    const c = db.product_costs.find((x) => x.product_id === p.id);
    const cost = c?.purchase_price ?? 0;
    row.purchase_price = cost;
    row.supplier_price = c?.supplier_price ?? cost;
    row.landed_addon = c?.landed_addon ?? 0;
    row.margin = marginPct(row.sale_price, cost);
    row.margins = Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, marginPct(v, cost)]));
  }
  return row;
}

function detail(db: InvDB, p: InvProduct, showCost: boolean): ProductDetail {
  const base = project(db, p, showCost, stockByProduct(db.stock_movements));
  const d: ProductDetail = { ...base, tracking: p.tracking ?? "none" };
  const extra = { supplier_id: p.supplier_id, description: p.description, max_stock: p.max_stock, shelf_location: p.shelf_location, website_title: p.website_title, website_text: p.website_text, website_category: p.website_category, image: p.image, datasheet: p.datasheet };
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) (d as unknown as Record<string, unknown>)[k] = v;
  return d;
}

function validate(db: InvDB, input: ProductInput, id?: string) {
  if (!input.name.trim()) throw new ApiError("invalid", "Product name is required.");
  const sku = input.sku.trim().toUpperCase();
  if (!sku) throw new ApiError("invalid", "SKU is required.");
  if (db.products.some((p) => p.sku.toUpperCase() === sku && p.id !== id)) throw new ApiError("duplicate_sku", `SKU ${sku} is already used.`);
  if (input.barcode && db.products.some((p) => p.barcode === input.barcode && p.id !== id)) throw new ApiError("duplicate_barcode", "This barcode is already used by another product.");
  if (!db.inv_categories.some((c) => c.id === input.category_id)) throw new ApiError("invalid", "Choose a category.");
  if (!(input.prices["retail"]! > 0)) throw new ApiError("invalid", "Retail price must be more than 0.");
  if (input.min_price && input.min_price > input.prices["retail"]!) throw new ApiError("invalid", "Lowest allowed price cannot be above the retail price.");
}

function writeProduct(db: InvDB, input: ProductInput, showCost: boolean, actor: { id: string; full_name: string }, id?: string): InvProduct {
  const t = new Date().toISOString();
  const existing = id ? db.products.find((p) => p.id === id) : undefined;
  if (id && !existing) throw new ApiError("not_found", "Product not found.");
  const p: InvProduct = {
    ...(existing ?? { id: uid("prd"), created_at: t, created_by: actor.id, is_active: true }),
    name: input.name.trim(), sku: input.sku.trim().toUpperCase(), category_id: input.category_id, brand_id: input.brand_id, unit: input.unit,
    barcode: input.barcode?.trim() || undefined, tracking: input.tracking, supplier_id: input.supplier_id || undefined, description: input.description?.trim() || undefined,
    vat_rate: input.vat_rate, min_price: input.min_price || undefined, reorder_level: input.reorder_level ?? 0, max_stock: input.max_stock || undefined,
    shelf_location: input.shelf_location?.trim() || undefined, show_on_website: !!input.show_on_website,
    website_title: input.website_title?.trim() || undefined, website_text: input.website_text?.trim() || undefined, website_category: input.website_category || undefined,
    image: input.image, datasheet: input.datasheet, updated_at: t,
  } as InvProduct;
  if (existing) Object.assign(existing, p); else db.products.push(p);
  for (const [list, price] of Object.entries(input.prices)) {
    const row = db.product_prices.find((r) => r.product_id === p.id && r.price_list === list);
    if (row) Object.assign(row, { price, updated_at: t }); else db.product_prices.push({ product_id: p.id, price_list: list, price, updated_at: t });
  }
  // Cost is written only by roles that can see it; others never touch product_costs.
  if (showCost && input.supplier_price !== undefined) {
    const addon = input.landed_addon ?? 0;
    const purchase = input.purchase_price ?? landedPurchasePrice(input.supplier_price, addon);
    const c = db.product_costs.find((r) => r.product_id === p.id);
    const next = { product_id: p.id, supplier_price: input.supplier_price, landed_addon: addon, purchase_price: purchase, updated_at: t };
    if (c) Object.assign(c, next); else db.product_costs.push(next);
  } else if (!existing) db.product_costs.push({ product_id: p.id, supplier_price: 0, landed_addon: 0, purchase_price: 0, updated_at: t });
  if (!existing && input.opening) {
    const cost = db.product_costs.find((r) => r.product_id === p.id)?.purchase_price ?? 0;
    let next = db.stock_movements.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    for (const [wh, qty] of Object.entries(input.opening)) {
      if (qty > 0) db.stock_movements.push({ id: next++, product_id: p.id, warehouse_id: wh, qty, move_type: "opening", ref_type: "product", ref_id: p.id, ref_label: "Opening stock", unit_cost: cost, user_name: actor.full_name, created_at: t });
    }
  }
  db.audit_log.unshift({ id: uid("aud"), actor_id: actor.id, actor_name: actor.full_name, action: existing ? "update" : "create", entity: "product", entity_id: p.id, summary: `${existing ? "Updated" : "Created"} product ${p.name} (${p.sku})`, created_at: t });
  return p;
}

// Content editors work in the CMS only; every other staff role may read products.
const PRODUCT_READ: AppRole[] = ["admin", "sales_manager", "sales_executive", "engineer", "accounts", "store_manager", "cashier"];

export const products = {
  async meta() {
    await delay(80, 160);
    const u = requireRoles(PRODUCT_READ);
    const db = inv();
    return {
      categories: structuredClone(db.inv_categories), brands: structuredClone(db.inv_brands), price_lists: structuredClone(db.price_lists),
      suppliers: db.suppliers.map((s) => ({ id: s.id, name: s.name })), warehouses: db.warehouses.map((w) => ({ id: w.id, name: w.name })),
      can_see_cost: costVisible(u.roles, db.role_permissions), can_write: hasAny(u.roles, WRITE), is_admin: u.roles.includes("admin"),
    };
  },
  async list(input: { category_id?: string; q?: string; include_inactive?: boolean } = {}): Promise<ProductRow[]> {
    await delay();
    const u = requireRoles(PRODUCT_READ);
    const db = inv();
    const show = costVisible(u.roles, db.role_permissions);
    const stock = stockByProduct(db.stock_movements);
    const q = input.q?.trim().toLowerCase();
    return db.products
      .filter((p) => !p.deleted_at && (input.include_inactive || p.is_active !== false) && (!input.category_id || p.category_id === input.category_id))
      .filter((p) => !q || `${p.name} ${p.sku} ${p.barcode ?? ""}`.toLowerCase().includes(q))
      .map((p) => project(db, p, show, stock));
  },
  async get(input: { id: string }): Promise<ProductDetail> {
    await delay();
    const u = requireRoles(PRODUCT_READ);
    const db = inv();
    const p = db.products.find((x) => x.id === input.id && !x.deleted_at);
    if (!p) throw new ApiError("not_found", "Product not found.");
    return detail(db, p, costVisible(u.roles, db.role_permissions));
  },
  async create(input: ProductInput): Promise<ProductDetail> {
    await delay();
    const u = requireRoles(WRITE);
    return transaction((d) => {
      const db = ensureInventory(d);
      validate(db, input);
      const show = costVisible(u.roles, db.role_permissions);
      return detail(db, writeProduct(db, input, show, u), show);
    });
  },
  async update(input: { id: string; data: ProductInput }): Promise<ProductDetail> {
    await delay();
    const u = requireRoles(WRITE);
    return transaction((d) => {
      const db = ensureInventory(d);
      validate(db, input.data, input.id);
      const show = costVisible(u.roles, db.role_permissions);
      return detail(db, writeProduct(db, input.data, show, u, input.id), show);
    });
  },
  /** Validate rows (preview) or import the valid ones (apply). */
  async importRows(input: { rows: ImportRow[]; apply?: boolean }) {
    await delay();
    const u = requireRoles(WRITE);
    const db0 = inv();
    const skus: string[] = db0.products.map((p) => p.sku.toUpperCase());
    const cats = db0.inv_categories.map((c) => c.name);
    const checked = input.rows.map((row, i) => {
      const errors = importRowErrors(row, skus, cats);
      if (!errors.length && row.sku) skus.push(String(row.sku).trim().toUpperCase());
      return { index: i + 1, row, errors };
    });
    if (!input.apply) return { checked, imported: 0 };
    const valid = checked.filter((c) => !c.errors.length);
    transaction((d) => {
      const db = ensureInventory(d);
      const show = costVisible(u.roles, db.role_permissions);
      const n = (v: unknown) => Number(String(v ?? "0").replace(/,/g, "")) || 0;
      for (const { row } of valid) {
        const cat = db.inv_categories.find((c) => c.name.toLowerCase() === String(row.category ?? "").toLowerCase()) ?? db.inv_categories[0]!;
        let brand = db.inv_brands.find((b) => b.name.toLowerCase() === String(row.brand ?? "Local").toLowerCase());
        if (!brand) { brand = { id: uid("br"), name: String(row.brand), is_active: true }; db.inv_brands.push(brand); }
        const retail = n(row.retail);
        writeProduct(db, {
          name: String(row.name), sku: String(row.sku), category_id: cat.id, brand_id: brand.id, unit: String(row.unit || "Piece"), tracking: "none",
          supplier_price: show ? n(row.purchase_price) : undefined, prices: { retail, dealer: n(row.dealer) || retail, project: n(row.project) || retail }, vat_rate: 15,
          opening: { "wh-dhk": n(row.opening_dhaka), "wh-ctg": n(row.opening_chattogram) }, reorder_level: n(row.reorder_level),
        }, show, u);
      }
      db.audit_log.unshift({ id: uid("aud"), actor_id: u.id, actor_name: u.full_name, action: "import", entity: "product", summary: `Imported ${valid.length} products from file`, created_at: new Date().toISOString() });
    });
    return { checked, imported: valid.length };
  },
  /** Preview (default) or apply a bulk sale-price change for one category and price list. */
  async bulkPrice(input: BulkPriceInput): Promise<BulkPriceRow[]> {
    await delay();
    const u = requireRoles(WRITE);
    if (!Number.isFinite(input.value) || input.value === 0) throw new ApiError("invalid", "Enter how much to raise the price by.");
    const run = (db: InvDB) => {
      const show = costVisible(u.roles, db.role_permissions);
      const rows: BulkPriceRow[] = [];
      for (const p of db.products.filter((x) => x.category_id === input.category_id && x.is_active !== false && !x.deleted_at)) {
        const pr = db.product_prices.find((r) => r.product_id === p.id && r.price_list === input.price_list);
        if (!pr) continue;
        const next = raisePrice(pr.price, input.mode, input.value);
        const r: BulkPriceRow = { id: p.id, name: p.name, sku: p.sku, old: pr.price, next };
        if (show) r.margin = marginPct(next, db.product_costs.find((c) => c.product_id === p.id)?.purchase_price ?? 0);
        rows.push(r);
        if (input.apply) Object.assign(pr, { price: next, updated_at: new Date().toISOString() });
      }
      return rows;
    };
    if (!input.apply) return run(inv());
    return transaction((d) => {
      const db = ensureInventory(d);
      const rows = run(db);
      const cat = db.inv_categories.find((c) => c.id === input.category_id)?.name;
      db.audit_log.unshift({ id: uid("aud"), actor_id: u.id, actor_name: u.full_name, action: "bulk_price", entity: "product_prices", summary: `Raised ${input.price_list} prices in ${cat} by ${input.value}${input.mode === "percent" ? "%" : " BDT"} (${rows.length} products)`, created_at: new Date().toISOString() });
      return rows;
    });
  },
  /** "Who can see the purchase price?" panel. */
  async costAccess(): Promise<Record<string, boolean>> {
    await delay(80, 160);
    requireUser();
    const db = inv();
    return Object.fromEntries(COST_TOGGLE_ROLES.map((r) => [r, costVisible([r], db.role_permissions)]));
  },
  async setCostAccess(input: { role: AppRole; visible: boolean }) {
    await delay();
    const u = requireRoles(["admin"]);
    if (NEVER_COST.includes(input.role) && input.visible) throw new ApiError("forbidden", "Cashiers and sales executives can never see the purchase price.");
    if (input.role === "admin" && !input.visible) throw new ApiError("forbidden", "Admin always sees the purchase price.");
    transaction((d) => {
      const db = ensureInventory(d);
      const targets: AppRole[] = input.role === "accounts" || input.role === "admin" ? ["accounts"] : [input.role];
      for (const role of targets) {
        const row = db.role_permissions.find((p) => p.role === role && p.resource === "purchase_price");
        if (row) row.level = input.visible ? "view" : "hidden"; else db.role_permissions.push({ role, resource: "purchase_price", level: input.visible ? "view" : "hidden" });
      }
      db.audit_log.unshift({ id: uid("aud"), actor_id: u.id, actor_name: u.full_name, action: "permission", entity: "role_permissions", summary: `${input.visible ? "Allowed" : "Hid"} purchase price for ${input.role}`, created_at: new Date().toISOString() });
    });
  },
};
