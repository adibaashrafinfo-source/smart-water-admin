// Browser side of the real backend. Same shape as the demo API: api.group.fn(input) returns a promise.
// Every call is a POST to /api/rpc on the cPanel Node app. The session is an HttpOnly cookie set by the server;
// the browser only keeps a small hint (user id + roles) so route guards can decide synchronously.
import { ApiError } from "../mock/model";
import type { AppRole } from "../types";
import { uploadFile, replaceFile } from "./media";

const HINT_KEY = "uh_session_v1";

type Access = Record<string, "full" | "own" | "view" | "none" | "hidden">;
interface SessionHint { user_id: string; roles: AppRole[]; access?: Access; remember?: boolean }

function stores(): Storage[] {
  try { return typeof window === "undefined" ? [] : [window.localStorage, window.sessionStorage]; } catch { return []; }
}
function readHint(): SessionHint | null {
  for (const s of stores()) {
    try {
      const raw = s.getItem(HINT_KEY);
      if (raw) { const h = JSON.parse(raw) as SessionHint; if (h && typeof h.user_id === "string" && Array.isArray(h.roles)) return h; }
    } catch { /* ignore */ }
  }
  return null;
}
function clearHint() { for (const s of stores()) { try { s.removeItem(HINT_KEY); } catch { /* ignore */ } } }
function writeHint(h: SessionHint) {
  clearHint();
  const [local, session] = stores();
  try { (h.remember ? local : session)?.setItem(HINT_KEY, JSON.stringify(h)); } catch { /* ignore */ }
}

export function httpSessionSnapshot(): { user_id: string; roles: AppRole[]; access: Access } | null {
  const h = readHint();
  return h ? { user_id: h.user_id, roles: h.roles, access: h.access ?? {} } : null;
}

/** Session is gone on the server: forget the hint and go to the sign-in page when inside the admin area. */
function sessionEnded() {
  clearHint();
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/admin") && !window.location.pathname.startsWith("/admin/login")) {
    window.location.assign(`/admin/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }
}

export async function parseResponse(res: Response, method: string): Promise<unknown> {
  let body: { result?: unknown; error?: { code?: string; message?: string } } | null = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || body?.error) {
    const code = body?.error?.code ?? (res.status === 503 ? "not_ready" : "server_error");
    if (res.status === 401 && !method.startsWith("auth.")) sessionEnded();
    throw new ApiError(code, body?.error?.message ?? (res.status === 503 ? "The server is not ready yet. Please try again in a minute." : "Something went wrong. Please try again."));
  }
  return body?.result;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Reads that fail only because the server is restarting (after an update) are tried again a few times. */
const isRead = (method: string) => /\.(list|get|me|overview|dashboard|meta|summary)$/.test(method);

export async function rpc<T = unknown>(method: string, input?: unknown): Promise<T> {
  const tries = isRead(method) || method === "auth.login" ? 4 : 1;
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    let res: Response;
    try {
      res = await fetch("/api/rpc", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-UH-Client": "web" },
        body: JSON.stringify({ method, input: input ?? null }),
      });
    } catch {
      lastErr = new ApiError("network", "Cannot reach the server. Check your internet connection and try again.");
      if (i < tries - 1) { await wait(700 * (i + 1)); continue; }
      throw lastErr;
    }
    if ([502, 503, 504].includes(res.status) && i < tries - 1) { await wait(900 * (i + 1)); continue; }
    return (await parseResponse(res, method)) as T;
  }
  throw lastErr;
}

type AnyFn = (input?: unknown) => Promise<unknown>;

/** Calls that need browser work before or after the server call. */
const special: Record<string, AnyFn> = {
  "auth.login": async (input) => {
    const r = await rpc<{ user: { id: string }; roles: AppRole[]; access: Access }>("auth.login", input);
    writeHint({ user_id: r.user.id, roles: r.roles, access: r.access, remember: (input as { remember?: boolean } | undefined)?.remember ?? true });
    return r;
  },
  "auth.logout": async () => {
    try { await rpc("auth.logout"); } finally { clearHint(); }
  },
  "auth.me": async () => {
    const me = await rpc<{ profile: { id: string }; roles: AppRole[]; access: Access } | null>("auth.me");
    if (!me) clearHint();
    else { const old = readHint(); writeHint({ user_id: me.profile.id, roles: me.roles, access: me.access, remember: old?.remember ?? true }); }
    return me;
  },
  // Files go as multipart to /api/upload (images are resized in the browser first).
  "media.upload": undefined as unknown as AnyFn,
  "media.replace": undefined as unknown as AnyFn,
  "media.resolve": async (input) => (input as { url: string }).url,
  // The browser demo caches sitemap.xml with a service worker. The server serves /sitemap.xml itself.
  "sitemap.sync": async () => undefined,
};

function groupProxy(group: string): Record<string, AnyFn> {
  return new Proxy({} as Record<string, AnyFn>, {
    get(_t, fn) {
      if (typeof fn !== "string") return undefined;
      const name = `${group}.${fn}`;
      if (name === "media.upload") return (file: File, options?: Parameters<typeof uploadFile>[1]) => uploadFile(file, options);
      if (name === "media.replace") return (input: { id: string; file: File }) => replaceFile(input);
      return special[name] ?? ((input?: unknown) => rpc(name, input));
    },
  });
}

export const httpApi = new Proxy({} as Record<string, Record<string, AnyFn>>, {
  get(_t, group) {
    return typeof group === "string" ? groupProxy(group) : undefined;
  },
});
