// Mock auth session. "Keep me signed in" stores it in localStorage, otherwise sessionStorage.
import type { MockUser, SessionRecord } from "./model";
import { load } from "./db";

export const SESSION_KEY = "uh_session_v1";

/** The cPanel server replaces browser storage with a per-request session (cookie + MySQL). */
export interface SessionDriver {
  read(): SessionRecord | null;
  write(rec: SessionRecord): void;
  clear(): void;
}
let driver: SessionDriver | null = null;
export function setSessionDriver(d: SessionDriver | null) {
  driver = d;
}

function stores(): Storage[] {
  if (typeof window === "undefined") return [];
  return [window.localStorage, window.sessionStorage];
}

export function readSession(): SessionRecord | null {
  if (driver) return driver.read();
  for (const s of stores()) {
    const raw = s.getItem(SESSION_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as SessionRecord;
      } catch {
        s.removeItem(SESSION_KEY);
      }
    }
  }
  return null;
}

export function writeSession(rec: SessionRecord) {
  if (driver) return driver.write(rec);
  clearSession();
  const [local, sess] = stores();
  (rec.remember ? local : sess)?.setItem(SESSION_KEY, JSON.stringify(rec));
}

export function clearSession() {
  if (driver) return driver.clear();
  for (const s of stores()) s.removeItem(SESSION_KEY);
}

/** Synchronous lookup, used by route guards and api role checks. */
export function currentUser(): MockUser | null {
  const rec = readSession();
  if (!rec) return null;
  const u = load().users.find((x) => x.id === rec.user_id);
  if (!u || !u.is_active) return null;
  return u;
}
