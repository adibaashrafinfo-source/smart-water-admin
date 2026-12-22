// MockDB: the whole demo database as one JSON object in localStorage.
// Only src/api/mock/* may import this file. Components go through `api`.
import type { MockDBShape } from "./model";
import { ApiError } from "./model";
import { runtime } from "./runtime";
import { buildCoreSeed } from "./seed/core";
import { buildInventorySeed } from "./seed/inventory";

export const DB_KEY = "uh_mockdb_v1";

let cache: MockDBShape | null = null;
let memoryStore: string | null = null; // SSR / private mode fallback

function storage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  if (typeof window !== "undefined" && window.localStorage) return window.localStorage;
  return {
    getItem: () => memoryStore,
    setItem: (_k, v) => void (memoryStore = v),
    removeItem: () => void (memoryStore = null),
  };
}

export function buildSeed(): MockDBShape {
  return { ...buildCoreSeed(), ...buildInventorySeed() } as MockDBShape;
}

/** Server mode: the Node server owns the cache (loaded from MySQL) and is told when `save` ran. */
let onSave: (() => void) | null = null;
export function setServerCache(db: MockDBShape | null, hook?: () => void) {
  cache = db;
  if (hook) onSave = hook;
}
export function getServerCache(): MockDBShape | null {
  return cache;
}

export function load(): MockDBShape {
  if (cache) return cache;
  if (runtime.server) throw new Error("Database is not loaded.");
  const raw = storage().getItem(DB_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as MockDBShape;
      if (parsed && parsed.version === 1 && Array.isArray(parsed.users)) {
        cache = parsed;
        return cache;
      }
    } catch {
      /* corrupted: fall through to reseed */
    }
  }
  cache = buildSeed();
  save(cache);
  return cache;
}

export function save(db: MockDBShape) {
  cache = db;
  if (runtime.server) { onSave?.(); return; }
  storage().setItem(DB_KEY, JSON.stringify(db));
}

export function reset(): MockDBShape {
  if (runtime.server) throw new ApiError("not_available", "Resetting is disabled on the live server.");
  const fresh = buildSeed();
  save(fresh);
  return fresh;
}

export function exportJson(): string {
  if (runtime.server) {
    // Never export password hashes.
    const copy = structuredClone(load());
    copy.users = copy.users.map((u) => ({ ...u, password: "" }));
    return JSON.stringify(copy, null, 2);
  }
  return JSON.stringify(load(), null, 2);
}

export function importJson(json: string) {
  if (runtime.server) throw new ApiError("not_available", "Import is disabled on the live server. Restore a MySQL backup instead.");
  let parsed: MockDBShape;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ApiError("invalid_json", "The file is not valid JSON.");
  }
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.users)) {
    throw new ApiError("invalid_backup", "This file is not a Smart Water demo data export.");
  }
  save(parsed);
}

/**
 * All-or-nothing change. `fn` edits a deep copy; it is saved only if fn returns without throwing.
 */
export function transaction<T>(fn: (draft: MockDBShape) => T): T {
  const draft = structuredClone(load());
  const result = fn(draft);
  save(draft);
  return result;
}

/** Test helper: forget the in-memory cache. */
export function _clearCache() {
  cache = null;
}
