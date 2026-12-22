import { ApiError, type MockUser, type MockUserPublic } from "./model";
import type { AppRole } from "../types";
import { currentUser } from "./session";
import { runtime } from "./runtime";
import { effectiveRoles } from "./access";
import { hasAny } from "@/lib/rules/roles";

/** Simulated network latency, 150 to 400 ms. */
export function delay(min = 150, max = 400) {
  if (runtime.noDelay) return Promise.resolve();
  // Demo latency only. Kept small so the demo feels quick but loading states still show.
  const ms = (min + Math.random() * (max - min)) * 0.2;
  return new Promise<void>((r) => setTimeout(r, ms));
}

/** Unique id. Uses crypto randomness (also used for public share tokens), so ids cannot be guessed. */
export function uid(prefix = "id") {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 14);
  return `${prefix}-${rand}${Date.now().toString(36).slice(-4)}`;
}

export function toPublic(u: MockUser): MockUserPublic {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, ...rest } = u;
  return rest;
}

export function requireUser(): MockUser {
  const u = currentUser();
  if (!u) throw new ApiError("unauthenticated", "Your session has ended. Please sign in again.");
  // A "full" grant in the permission matrix adds the abilities of the matching role.
  const roles = effectiveRoles(u.roles);
  return roles.length === u.roles.length ? u : { ...u, roles };
}

export function requireRoles(roles: AppRole[]): MockUser {
  const u = requireUser();
  if (!hasAny(u.roles, roles)) throw new ApiError("forbidden", "You do not have access to this action.");
  return u;
}
