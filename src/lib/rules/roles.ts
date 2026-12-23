import type { AppRole } from "@/api/types";

export const DEMO_PASSWORD = "Demo@1234";

export const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  sales_manager: "Sales Manager",
  sales_executive: "Sales Executive",
  engineer: "Engineer",
  accounts: "Accounts Manager",
  store_manager: "Store Manager",
  cashier: "Cashier",
  content_editor: "Content Editor",
};

export const DEMO_ACCOUNTS: Array<{ role: AppRole; email: string }> = [
  { role: "admin", email: "admin@smartwater.demo" },
  { role: "sales_manager", email: "sales.manager@smartwater.demo" },
  { role: "sales_executive", email: "sales.exec@smartwater.demo" },
  { role: "engineer", email: "engineer@smartwater.demo" },
  { role: "accounts", email: "accounts@smartwater.demo" },
  { role: "store_manager", email: "store@smartwater.demo" },
  { role: "cashier", email: "cashier@smartwater.demo" },
];

export const hasRole = (roles: readonly AppRole[] | undefined, role: AppRole) => !!roles?.includes(role);
export const hasAny = (roles: readonly AppRole[] | undefined, want: readonly AppRole[]) => !!roles?.some((r) => want.includes(r));

/** Purchase price, landed cost, profit and margin. Never for cashier or sales executive. */
export const canSeeCost = (roles: readonly AppRole[] | undefined) => hasAny(roles, ["admin", "accounts"]);

export type AdminModule = "crm" | "inventory" | "procurement" | "accounts" | "settings";

const CRM: AppRole[] = ["admin", "sales_manager", "sales_executive", "engineer", "accounts", "store_manager"];
const INVENTORY: AppRole[] = ["admin", "sales_manager", "engineer", "accounts", "store_manager"];

/** Prompt 10 CRM screens: shared by route guards and the mock API. Accounts cannot open Leads. */
export const CRM_ACCESS = {
  dashboard: CRM,
  leads: ["admin", "sales_manager", "sales_executive"] as AppRole[],
  customers: ["admin", "sales_manager", "sales_executive", "engineer", "accounts", "store_manager"] as AppRole[],
  /** Prompt 11. Engineers and accounts view quotations; only sales roles edit. */
  quotations: ["admin", "sales_manager", "sales_executive", "engineer", "accounts"] as AppRole[],
  quotations_edit: ["admin", "sales_manager", "sales_executive"] as AppRole[],
  approve_discount: ["admin", "sales_manager"] as AppRole[],
  surveys: ["admin", "sales_manager", "sales_executive", "engineer", "accounts"] as AppRole[],
  surveys_edit: ["admin", "sales_manager", "engineer"] as AppRole[],
  projects: ["admin", "sales_manager", "sales_executive", "engineer", "accounts", "store_manager"] as AppRole[],
  projects_edit: ["admin", "sales_manager", "engineer"] as AppRole[],
  milestones: ["admin", "accounts"] as AppRole[],
  service: ["admin", "sales_manager", "sales_executive", "engineer", "accounts"] as AppRole[],
  service_edit: ["admin", "sales_manager", "engineer"] as AppRole[],
  tasks: ["admin", "sales_manager", "sales_executive", "engineer", "accounts", "store_manager"] as AppRole[],
  reports: ["admin", "sales_manager", "sales_executive", "accounts"] as AppRole[],
} as const;

/** Prompt 9 inventory screens: one list used by route guards and the mock API. */
export const INV_ACCESS = {
  dashboard: INVENTORY,
  sales: ["admin", "accounts", "store_manager", "sales_manager"] as AppRole[],
  parties: ["admin", "accounts", "store_manager", "sales_manager"] as AppRole[],
  reports: ["admin", "store_manager", "accounts"] as AppRole[],
  settings: ["admin"] as AppRole[],
  stock: ["admin", "store_manager", "accounts"] as AppRole[],
  pos: ["admin", "cashier"] as AppRole[],
} as const;

// ---------------------------------------------------------------------------------------------
// Permission matrix. One row per screen group, one level per role. The Roles and permissions screen edits it;
// the server and the menus read it. Stored rows (role_permissions) override these defaults.
// ---------------------------------------------------------------------------------------------
export type Level = "full" | "own" | "view" | "none" | "hidden";
export type Access = Record<string, Level>;

export const ROLE_ORDER: AppRole[] = ["admin", "sales_manager", "sales_executive", "engineer", "accounts", "store_manager", "cashier", "content_editor"];

/** key, label, plain-words hint, default level for each role in ROLE_ORDER. */
export const PERMISSION_ROWS: Array<{ key: string; label: string; hint: string; levels: Level[] }> = [
  { key: "leads", label: "Leads & inquiries", hint: "Sales enquiries and follow-up", levels: ["full", "full", "own", "view", "none", "none", "none", "none"] },
  { key: "customers", label: "Customers", hint: "Customer list and history", levels: ["full", "full", "own", "view", "none", "view", "none", "none"] },
  { key: "quotations", label: "Quotations", hint: "Price offers to customers", levels: ["full", "full", "own", "view", "none", "none", "none", "none"] },
  { key: "projects", label: "Surveys & projects", hint: "Site surveys and running projects", levels: ["full", "full", "view", "full", "none", "view", "none", "none"] },
  { key: "service", label: "Service & AMC", hint: "Service tickets and yearly contracts", levels: ["full", "full", "view", "full", "none", "none", "none", "none"] },
  { key: "reports", label: "Sales reports", hint: "CRM reports", levels: ["full", "full", "own", "none", "none", "none", "none", "none"] },
  { key: "inventory", label: "Inventory", hint: "Products, stock, purchases, invoices", levels: ["full", "view", "view", "view", "none", "full", "none", "none"] },
  { key: "procurement", label: "Procurement", hint: "Purchase requests, orders, import shipments, goods receiving", levels: ["full", "none", "none", "own", "none", "full", "none", "none"] },
  { key: "pos", label: "POS (counter sale)", hint: "Sell at the counter", levels: ["full", "none", "none", "none", "none", "none", "full", "none"] },
  { key: "accounts", label: "Accounts", hint: "Sales, profit, expenses, salary reports", levels: ["full", "none", "none", "none", "full", "none", "none", "none"] },
  { key: "employees", label: "Employees & salary", hint: "Staff records and monthly salary sheet", levels: ["full", "none", "none", "none", "full", "none", "none", "none"] },
  { key: "cms", label: "Website (CMS)", hint: "Edit the public website", levels: ["full", "none", "none", "none", "none", "none", "none", "full"] },
  { key: "settings", label: "Users & settings", hint: "Users, roles, company settings", levels: ["full", "none", "none", "none", "none", "none", "none", "none"] },
];

const RANK: Record<string, number> = { none: 0, hidden: 0, view: 1, own: 2, full: 3 };
export const levelRank = (l: string | undefined) => RANK[l ?? "none"] ?? 0;

/** Level for one role: stored row first, then the default. */
export function levelOf(role: AppRole, resource: string, rows?: ReadonlyArray<{ role: string; resource: string; level: string }>): Level {
  const row = rows?.find((r) => r.role === role && r.resource === resource);
  if (row) return row.level as Level;
  const def = PERMISSION_ROWS.find((r) => r.key === resource);
  const i = ROLE_ORDER.indexOf(role);
  return (def && i >= 0 ? def.levels[i] : "none") as Level;
}

/** Best level over all of a user's roles, for every screen group. */
export function accessFor(roles: readonly AppRole[], rows?: ReadonlyArray<{ role: string; resource: string; level: string }>): Access {
  const out: Access = {};
  for (const r of PERMISSION_ROWS) {
    let best: Level = "none";
    for (const role of roles) {
      const l = role === "admin" ? "full" : levelOf(role, r.key, rows);
      if (levelRank(l) > levelRank(best)) best = l;
    }
    out[r.key] = best;
  }
  return out;
}

const defaultLevel = (role: AppRole, resource: string): Level => levelOf(role, resource, undefined);

/**
 * Roles a user effectively has. A "Full" grant that goes beyond the role's built-in level adds the abilities of the role built
 * for that work: Full POS -> Cashier, Full Inventory -> Store Manager, Full on Leads + Customers + Quotations -> Sales Manager,
 * Full Website -> Content Editor, Full Accounts or Employees -> Accounts Manager. Admins are unchanged.
 */
export function impliedRoles(roles: readonly AppRole[], rows?: ReadonlyArray<{ role: string; resource: string; level: string }>): AppRole[] {
  if (roles.includes("admin")) return [...roles];
  const out = new Set<AppRole>(roles);
  for (const role of roles) {
    const raised = (k: string) => levelOf(role, k, rows) === "full" && defaultLevel(role, k) !== "full";
    const full = (k: string) => levelOf(role, k, rows) === "full";
    if (raised("pos")) out.add("cashier");
    if (raised("inventory") || raised("procurement")) out.add("store_manager");
    if (["leads", "customers", "quotations"].every(full) && ["leads", "customers", "quotations"].some(raised)) out.add("sales_manager");
    if (raised("cms")) out.add("content_editor");
    if (raised("accounts") || raised("employees")) out.add("accounts");
  }
  return [...out];
}

const CRM_ANY = ["leads", "customers", "quotations", "projects", "service", "reports"];

/** Which permission rows decide this screen. null = not covered by the matrix. */
export function resourcesOfPath(pathname: string): string[] | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/admin" || p === "/admin/crm") return CRM_ANY;
  if (p.startsWith("/admin/crm/leads")) return ["leads"];
  if (p.startsWith("/admin/crm/customers")) return ["customers"];
  if (p.startsWith("/admin/crm/quotations")) return ["quotations"];
  if (p.startsWith("/admin/crm/surveys") || p.startsWith("/admin/crm/projects")) return ["projects"];
  if (p.startsWith("/admin/crm/service")) return ["service"];
  if (p.startsWith("/admin/crm/reports")) return ["reports"];
  if (p.startsWith("/admin/crm/employees")) return ["employees"];
  if (p.startsWith("/admin/crm/tasks")) return CRM_ANY;
  if (p.startsWith("/admin/procurement/requests")) return ["procurement"];
  if (p.startsWith("/admin/procurement")) return ["procurement"];
  if (p.startsWith("/admin/inventory/pos")) return ["pos"];
  if (p.startsWith("/admin/inventory/invoices") || p.startsWith("/admin/inventory/dues") || p.startsWith("/admin/inventory/returns")) return ["inventory", "pos"];
  if (p.startsWith("/admin/inventory")) return ["inventory"];
  if (p.startsWith("/admin/accounts/payroll")) return ["accounts", "employees"];
  if (p.startsWith("/admin/accounts")) return ["accounts"];
  if (p === "/admin/settings/audit-log") return ["settings"];
  if (p.startsWith("/admin/settings")) return ["settings"];
  return null;
}

/** Which permission rows decide an API group (all of them "none" = refused). null = open to every signed-in user. */
export function resourcesOfApi(group: string, fn: string): string[] | null {
  switch (group) {
    case "leads": return ["leads"];
    case "customers": return ["customers"];
    case "quotations": return /^public/.test(fn) ? null : ["quotations"];
    // Customer and engineer names for pick lists: Tasks and Quotations need them too.
    case "surveys": return fn === "options" ? CRM_ANY : ["projects"];
    case "projects": return fn === "markReceived" ? ["projects", "accounts"] : ["projects"];
    case "service": return ["service"];
    case "crm": return fn === "dashboard" ? CRM_ANY : null;
    case "reports": return fn === "crm" ? ["reports"] : ["inventory", "accounts"];
    case "purchases": case "suppliers": case "parties": return ["inventory", "procurement"];
    case "procurement": return ["procurement"];
    // The read-only product list is also the item picker in quotations and service tickets.
    case "products": return fn === "list" ? ["inventory", "quotations", "service"] : ["inventory"];
    case "stock": case "salesBook": case "forecast": case "invSettings": return ["inventory"];
    case "inventory": return ["inventory", "pos"];
    case "sales": return fn === "publicView" ? null : ["inventory", "pos", "accounts"];
    case "pos": return ["pos"];
    case "dues": return ["inventory", "pos", "accounts"];
    case "accounts": return ["accounts"];
    case "payroll": case "advances": case "employees": return ["accounts", "employees"];
    case "cms": return /^getPublished/.test(fn) ? null : ["cms"];
    case "collections": return ["cms"];
    case "inquiries": return fn === "submit" ? null : ["cms", "leads"];
    case "users": return ["settings"];
    case "audit": return ["settings"];
    default: return null;
  }
}

export function canUseResources(access: Access, resources: string[] | null): boolean {
  return !resources || resources.some((r) => levelRank(access[r]) > 0);
}

function staticCanAccess(roles: readonly AppRole[] | undefined, pathname: string): boolean {
  if (!roles?.length) return false;
  const p = pathname.replace(/\/+$/, "") || "/";
  if (!p.startsWith("/admin")) return true;
  if (p === "/admin/login") return true;
  if (p.startsWith("/admin/procurement/requests")) return hasAny(roles, ["admin", "store_manager", "engineer", "accounts", "sales_manager"]);
  if (p.startsWith("/admin/procurement")) return hasAny(roles, ["admin", "store_manager", "accounts"]);
  if (p.startsWith("/admin/accounts")) return hasAny(roles, ["admin", "accounts"]);
  if (p.startsWith("/admin/crm/employees")) return hasAny(roles, ["admin", "accounts"]);
  if (p.startsWith("/admin/crm/leads")) return hasAny(roles, CRM_ACCESS.leads);
  if (p.startsWith("/admin/crm/customers")) return hasAny(roles, CRM_ACCESS.customers);
  if (p.startsWith("/admin/crm/quotations")) return hasAny(roles, CRM_ACCESS.quotations);
  if (p.startsWith("/admin/crm/surveys")) return hasAny(roles, CRM_ACCESS.surveys);
  if (p.startsWith("/admin/crm/projects")) return hasAny(roles, CRM_ACCESS.projects);
  if (p.startsWith("/admin/crm/service")) return hasAny(roles, CRM_ACCESS.service);
  if (p.startsWith("/admin/crm/tasks")) return hasAny(roles, CRM_ACCESS.tasks);
  if (p.startsWith("/admin/crm/reports")) return hasAny(roles, CRM_ACCESS.reports);
  if (p === "/admin" || p.startsWith("/admin/crm")) return hasAny(roles, CRM);
  if (p.startsWith("/admin/inventory/pos")) return hasAny(roles, ["admin", "cashier"]);
  if (p.startsWith("/admin/inventory/invoices") || p.startsWith("/admin/inventory/dues")) return hasAny(roles, ["admin", "cashier", "accounts", "store_manager", "sales_manager"]);
  if (p.startsWith("/admin/inventory/returns")) return hasAny(roles, ["admin", "accounts", "store_manager"]);
  if (p.startsWith("/admin/inventory/products") && p.endsWith("/new")) return hasAny(roles, ["admin", "store_manager", "accounts"]);
  if (p.startsWith("/admin/inventory/products") && hasRole(roles, "sales_executive")) return true;
  if (p.startsWith("/admin/inventory/stock") || p.startsWith("/admin/inventory/purchases")) return hasAny(roles, ["admin", "store_manager", "accounts"]);
  if (p.startsWith("/admin/inventory/settings")) return hasAny(roles, INV_ACCESS.settings);
  if (p.startsWith("/admin/inventory/reports")) return hasAny(roles, INV_ACCESS.reports);
  if (p.startsWith("/admin/inventory/sales")) return hasAny(roles, INV_ACCESS.sales);
  if (p.startsWith("/admin/inventory/parties")) return hasAny(roles, INV_ACCESS.parties);
  if (p.startsWith("/admin/inventory")) return hasAny(roles, INVENTORY);
  if (p === "/admin/settings/audit-log") return hasAny(roles, ["admin", "accounts"]);
  if (p.startsWith("/admin/settings")) return hasRole(roles, "admin");
  return hasRole(roles, "admin");
}

/**
 * Can this user open this admin path? Without `access` the built-in role lists decide (used by tests and as the fallback).
 * With `access` (the permission matrix for this user): "none" always hides the screen, "full" gives the abilities of the role
 * built for that section, and "view"/"own" keep what the role can already do there.
 */
export function canAccessPath(roles: readonly AppRole[] | undefined, pathname: string, access?: Access): boolean {
  if (!access || !roles?.length) return staticCanAccess(roles, pathname);
  if (!pathname.replace(/\/+$/, "").startsWith("/admin") || pathname === "/admin/login") return staticCanAccess(roles, pathname);
  const res = resourcesOfPath(pathname);
  if (!res) return staticCanAccess(roles, pathname);
  if (Math.max(...res.map((r) => levelRank(access[r]))) === 0) return false; // "No access" hides the screen for good
  // `roles` already includes what a "Full" grant adds (the server sends the effective roles), so the built-in per-screen limits apply to them.
  return staticCanAccess(roles, pathname);
}

export const MODULE_HOME: Record<AdminModule, string> = {
  crm: "/admin",
  procurement: "/admin/procurement",
  accounts: "/admin/accounts",
  inventory: "/admin/inventory",
  settings: "/admin/settings/users",
};

/** Entry path of a module for this role (cashier's inventory entry is POS). */
export function moduleEntry(roles: readonly AppRole[], m: AdminModule, access?: Access): string | null {
  const ok = (path: string) => canAccessPath(roles, path, access);
  if (m === "inventory") {
    for (const p of ["/admin/inventory", "/admin/inventory/pos", "/admin/inventory/products"]) if (ok(p)) return p;
    return null;
  }
  if (m === "settings") {
    for (const p of ["/admin/settings/users", "/admin/settings/audit-log"]) if (ok(p)) return p;
    return null;
  }
  if (m === "procurement") return ok("/admin/procurement") ? "/admin/procurement" : ok("/admin/procurement/requests") ? "/admin/procurement/requests" : null;
  if (m === "accounts") return ok("/admin/accounts") ? "/admin/accounts" : ok("/admin/accounts/payroll") ? "/admin/accounts/payroll" : null;
  if (ok("/admin")) return "/admin";
  for (const p of ["/admin/crm/leads", "/admin/crm/customers", "/admin/crm/quotations", "/admin/crm/projects", "/admin/crm/service", "/admin/crm/reports"]) if (ok(p)) return p;
  return null;
}

export function visibleModules(roles: readonly AppRole[], access?: Access): AdminModule[] {
  return (["crm", "inventory", "procurement", "accounts", "settings"] as AdminModule[]).filter((m) => moduleEntry(roles, m, access));
}

/** Where to land after sign in: the first module this user may open. */
export function homeFor(roles: readonly AppRole[], access?: Access): string {
  if (hasRole(roles, "admin")) return "/admin";
  const order: AdminModule[] = ["crm", "inventory", "procurement", "accounts", "settings"];
  for (const m of order) { const e = moduleEntry(roles, m, access); if (e) return e; }
  return "/admin";
}

export function moduleOfPath(pathname: string): AdminModule {
  if (pathname.startsWith("/admin/inventory")) return "inventory";
  if (pathname.startsWith("/admin/procurement")) return "procurement";
  if (pathname.startsWith("/admin/accounts")) return "accounts";
  if (pathname.startsWith("/admin/settings")) return "settings";
  return "crm";
}

// ---------------------------------------------------------------------------------------------
// Per-user access. The admin ticks sections when creating a user; the user sees those and nothing else.
// The designation (job title) is only a label and never grants access.
// ---------------------------------------------------------------------------------------------
export type SectionKey = "pos" | "crm" | "projects" | "inventory" | "procurement" | "accounts";
/** For CRM: does the user see only their own records, or the whole team's? */
export type CrmScope = "own" | "all";

export const SECTIONS: Array<{ key: SectionKey; label: string; hint: string; resources: string[]; role: AppRole }> = [
  { key: "pos", label: "POS", hint: "Counter sale, invoices, customer dues", resources: ["pos"], role: "cashier" },
  { key: "crm", label: "CRM", hint: "Leads, customers, quotations, tasks, reports", resources: ["leads", "customers", "quotations", "reports"], role: "sales_executive" },
  { key: "projects", label: "Project management", hint: "Site surveys, projects, service and AMC", resources: ["projects", "service"], role: "engineer" },
  { key: "inventory", label: "Inventory", hint: "Products, stock, purchases, sales", resources: ["inventory"], role: "store_manager" },
  { key: "procurement", label: "Procurement", hint: "Purchase requests, orders, shipments, receiving", resources: ["procurement"], role: "store_manager" },
  { key: "accounts", label: "Accounts", hint: "Sales and profit, expenses, salary, employees", resources: ["accounts", "employees"], role: "accounts" },
];

/** The role abilities that come with the ticked sections. */
export function rolesForSections(sections: readonly SectionKey[], crmScope: CrmScope = "own"): AppRole[] {
  const roles = SECTIONS.filter((s) => sections.includes(s.key)).map((s) => (s.key === "crm" && crmScope === "all" ? "sales_manager" : s.role));
  return [...new Set(roles)];
}

/** Ticked sections are open; every other row is "none", whatever the role matrix says. */
export function accessForSections(sections: readonly SectionKey[]): Access {
  const open = new Set(SECTIONS.filter((s) => sections.includes(s.key)).flatMap((s) => s.resources));
  return Object.fromEntries(PERMISSION_ROWS.map((r) => [r.key, open.has(r.key) ? "full" : "none"]));
}

/** Starting ticks when editing a user who still works from the role matrix: only what they can change today. */
export function sectionsFromAccess(access: Access): SectionKey[] {
  return SECTIONS.filter((s) => s.resources.some((r) => levelRank(access[r]) >= levelRank("own"))).map((s) => s.key);
}

/** Sign-in ID: an email address, or a short user ID such as "rahim01". */
export const isLoginId = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || /^[a-z0-9][a-z0-9._-]{2,39}$/i.test(v);
