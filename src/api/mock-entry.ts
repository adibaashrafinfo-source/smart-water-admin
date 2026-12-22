// The browser demo API: every call runs against the MockDB in localStorage.
// The cPanel build (vite.cpanel.config.ts) aliases this file to mock-entry.stub.ts, so none of the demo
// data or business logic is shipped to visitors. The Node server imports it to run the same logic on MySQL.
import type { ApiContract } from "./contract";
import { currentUser } from "./mock/session";
import { auth, users, permissions, auditApi, system, notifications, settings } from "./mock/auth";
import { cms } from './mock/cms';
import { catalog, publicProjects } from './mock/catalog';
import { media } from './mock/media';
import { inquiries } from './mock/inquiries';
import { cmsAdmin } from './mock/cms-admin';
import { collections } from './mock/collections';
import { publicCollections } from './mock/public-collections';
import { sitemap } from './mock/sitemap';
import { products } from './mock/inventory';
import { stock, purchases, suppliers } from './mock/stock';
import { pos, sales, forecast } from './mock/sales';
import { crm, leads, customers, activities, tasks } from './mock/crm';
import { inventoryDashboard, salesBook, quotations, orders, projectJobs, parties, reports, invSettings } from './mock/sales-ops';
import { surveys, crmQuotations, crmProjects, service, crmReports, crmSettings } from './mock/crm-ops';
import { employees, payroll, advances } from './mock/hr';
import { accounts } from './mock/accounts';
import { procurement } from './mock/procurement';
import { dues } from './mock/dues';
import { currentUser as sessionUser } from './mock/session';
import { ApiError } from './mock/model';
import { effectiveRoles, userAccess } from './mock/access';
import { canUseResources, resourcesOfApi } from '@/lib/rules/roles';

type DeepPartial<T> = { [K in keyof T]?: Partial<T[K]> };

const baseApi = {
  catalog,
  products,
  stock,
  purchases,
  suppliers,
  media,
  inquiries,
  cms: { ...cms, ...cmsAdmin },
  collections,
  auth,
  users,
  permissions,
  audit: auditApi,
  system,
  notifications,
  settings,
} satisfies DeepPartial<ApiContract>;

const rawApi = {
  ...baseApi, crm, leads, customers, activities, tasks, publicProjects, publicCollections, sitemap, pos, forecast,
  sales: { ...sales, ...orders },
  inventory: inventoryDashboard, salesBook, parties, invSettings, surveys, service,
  quotations: { ...quotations, ...crmQuotations },
  projects: { ...projectJobs, ...crmProjects },
  reports: { ...reports, ...crmReports },
  settings: { ...settings, ...crmSettings },
  accounts, employees, payroll, advances, procurement, dues,
};

type Fn = (...args: never[]) => Promise<unknown>;

/**
 * Every call is checked against the permission matrix first: a signed-in user whose level is "none" for all the sections a
 * call belongs to is refused, whatever the screen shows. (Calls open to visitors, and the user's own profile calls, are not covered.)
 */
function guarded<T extends Record<string, Record<string, unknown>>>(api: T): T {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [group, fns] of Object.entries(api)) {
    out[group] = {};
    for (const [name, fn] of Object.entries(fns)) {
      if (typeof fn !== "function") { out[group]![name] = fn; continue; }
      out[group]![name] = (...args: never[]) => {
        const u = sessionUser();
        if (u && !u.roles.includes("admin") && !canUseResources(userAccess(u.roles), resourcesOfApi(group, name))) {
          return Promise.reject(new ApiError("forbidden", "You do not have access to this section. Ask an admin."));
        }
        return (fn as Fn)(...args);
      };
    }
  }
  return out as T;
}

export const mockApi = guarded(rawApi);

/** Synchronous session read for route guards (browser only). */
export function mockSessionSnapshot(): { user_id: string; roles: import("./types").AppRole[]; access: import("./mock/model").AuthResult["access"] } | null {
  const u = currentUser();
  return u ? { user_id: u.id, roles: effectiveRoles(u.roles), access: userAccess(u.roles) } : null;
}
export type MockApi = typeof mockApi;
