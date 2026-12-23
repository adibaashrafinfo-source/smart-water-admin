// Permission matrix as the API sees it: who may use which section, and what a "full" grant adds.
import { load, transaction } from "./db";
import { accessFor, accessForSections, impliedRoles, PERMISSION_ROWS, ROLE_ORDER, type Access, type SectionKey } from "@/lib/rules/roles";
import type { AppRole } from "../types";

const PERM_VERSION = 2;

type Subject = { roles: readonly AppRole[]; sections?: readonly SectionKey[] | undefined };

export function userAccess(user: Subject): Access {
  if (user.sections && !user.roles.includes("admin")) return accessForSections(user.sections);
  return accessFor(user.roles, load().role_permissions);
}

/** The user's own roles plus the abilities a "full" grant on a section implies (admins and per-user access unchanged). */
export function effectiveRoles(user: Subject): AppRole[] {
  return user.sections ? [...user.roles] : impliedRoles(user.roles, load().role_permissions);
}

/**
 * One-time clean-up for data created before the Accounts Manager role was narrowed to Accounts only:
 * the old stored rows for that role are dropped so the new defaults apply.
 */
export function ensurePermissions(): void {
  const db = load() as unknown as { perm_v?: number };
  if (db.perm_v === PERM_VERSION) return;
  transaction((d) => {
    const x = d as unknown as { perm_v?: number };
    const keys = new Set(PERMISSION_ROWS.map((r) => r.key));
    d.role_permissions = d.role_permissions.filter((p) => !(p.role === "accounts" && keys.has(p.resource)) && !["crm"].includes(p.resource));
    x.perm_v = PERM_VERSION;
  });
}

export const ROLES_IN_ORDER = ROLE_ORDER;
