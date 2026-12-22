// Smart Water & Technologies web server for a cPanel "Setup Node.js App".
// One process serves: the website/admin (static files), /api/rpc (all business calls), /api/upload and /uploads.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import sanitizeHtml from "sanitize-html";
import { ApiError } from "../src/api/mock/model";
import { configureRuntime } from "../src/api/mock/runtime";
import { setSessionDriver } from "../src/api/mock/session";
import { setHtmlSanitizer } from "../src/lib/rules/sanitize";
import { config, missingDbConfig } from "./config";
import { BusyError, DbRuntime, requestContext, type RequestContext } from "./db-runtime";
import { installIfNeeded } from "./install";
import { BUCKETS, EXT_MIME, PUBLIC_BUCKETS, removeStoredFile, replaceMedia, upload, type UploadFields, type UploadedPart } from "./media";
import { MysqlStore, StaleError } from "./mysql-store";
import { hashPassword, verifyPassword } from "./passwords";
import { PUBLIC_METHODS, isReadOnly, lookup, serverApi } from "./api";
import { runCli } from "./cli";

// Node 18 has no global `crypto`; the business logic uses it for ids and share links.
if (!(globalThis as { crypto?: unknown }).crypto) (globalThis as { crypto?: unknown }).crypto = crypto.webcrypto;
process.on("unhandledRejection", (e) => console.error("[unhandledRejection]", e));
process.on("uncaughtException", (e) => { console.error("[uncaughtException]", e); setTimeout(() => process.exit(1), 100); });

// ---------- wiring the business logic to this server ----------
configureRuntime({ server: true, noDelay: true, origin: config.publicUrl, hashPassword, verifyPassword });
setSessionDriver({
  read: () => { const c = requestContext.getStore(); return c?.userId ? { token: "", user_id: c.userId, remember: c.remember, created_at: "" } : null; },
  write: (rec) => { const c = requestContext.getStore(); if (c) c.newSession = { userId: rec.user_id, remember: rec.remember }; },
  clear: () => { const c = requestContext.getStore(); if (c) c.endSession = true; },
});
setHtmlSanitizer((html) =>
  sanitizeHtml(html, {
    allowedTags: ["p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "u", "s", "blockquote", "code", "pre", "ul", "ol", "li", "a", "img", "figure", "figcaption", "table", "thead", "tbody", "tr", "th", "td", "span", "div", "sub", "sup"],
    allowedAttributes: { a: ["href", "name", "target", "rel", "title"], img: ["src", "alt", "width", "height", "loading", "title"], th: ["colspan", "rowspan"], td: ["colspan", "rowspan"], "*": ["class"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    transformTags: { a: (tag, attribs) => ({ tagName: tag, attribs: attribs["target"] === "_blank" ? { ...attribs, rel: "noopener noreferrer" } : attribs }) },
  }),
);

// ---------- state ----------
type Phase = "starting" | "ready" | "needs_config" | "needs_admin" | "error";
let phase: Phase = "starting";
let phaseMessage = "Starting...";
let db: DbRuntime | null = null;

const log = (msg: string, extra?: unknown) => console.log(`${new Date().toISOString()} ${msg}`, extra ?? "");

// ---------- small helpers ----------
class Limiter {
  private hits = new Map<string, { n: number; reset: number }>();
  constructor(private max: number, private windowMs: number) {}
  /** Returns true when the caller is over the limit. */
  take(key: string, count = 1): boolean {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || h.reset < now) { this.hits.set(key, { n: count, reset: now + this.windowMs }); return count > this.max; }
    h.n += count;
    return h.n > this.max;
  }
  reset(key: string) { this.hits.delete(key); }
  peek(key: string): boolean { const h = this.hits.get(key); return !!h && h.reset > Date.now() && h.n > this.max; }
  sweep() { const now = Date.now(); for (const [k, h] of this.hits) if (h.reset < now) this.hits.delete(k); }
}
const loginFailures = new Limiter(8, 15 * 60_000);
const apiLimit = new Limiter(900, 60_000);
const publicWrites = new Limiter(12, 60 * 60_000);
setInterval(() => { loginFailures.sweep(); apiLimit.sweep(); publicWrites.sweep(); }, 5 * 60_000).unref();

const clientIp = (req: http.IncomingMessage) =>
  String(req.headers["x-forwarded-for"] ?? "").split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
const isHttps = (req: http.IncomingMessage) => String(req.headers["x-forwarded-proto"] ?? "").split(",")[0]?.trim() === "https" || (req.socket as { encrypted?: boolean }).encrypted === true;
const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

function parseCookies(req: http.IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookieHeader(req: http.IncomingMessage, token: string, maxAgeSec: number | null): string {
  const secure = config.cookieSecure === "true" || (config.cookieSecure === "auto" && isHttps(req));
  return [`uh_sid=${token}`, "Path=/", "HttpOnly", "SameSite=Lax", secure ? "Secure" : "", maxAgeSec === null ? "" : `Max-Age=${maxAgeSec}`].filter(Boolean).join("; ");
}

function securityHeaders(req: http.IncomingMessage, res: http.ServerResponse) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (isHttps(req)) res.setHeader("Strict-Transport-Security", "max-age=31536000");
}

async function readBody(req: http.IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > limit) throw new ApiError("too_large", "The request is too large.");
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new ApiError("too_large", "The request is too large.");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

function sendJson(req: http.IncomingMessage, res: http.ServerResponse, status: number, body: string, extra: Record<string, string | string[]> = {}) {
  const buf = Buffer.from(body, "utf8");
  const headers: Record<string, string | number | string[]> = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra };
  if (buf.length > 1024 && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) {
    zlib.gzip(buf, (err, zipped) => {
      if (err) { res.writeHead(status, { ...headers, "Content-Length": buf.length }); res.end(buf); return; }
      res.writeHead(status, { ...headers, "Content-Encoding": "gzip", "Content-Length": zipped.length, Vary: "Accept-Encoding" });
      res.end(zipped);
    });
    return;
  }
  res.writeHead(status, { ...headers, "Content-Length": buf.length });
  res.end(buf);
}

const STATUS: Record<string, number> = {
  unauthenticated: 401, forbidden: 403, not_found: 404, rate_limit: 429, too_large: 413, not_ready: 503, busy: 503,
};
function errorBody(code: string, message: string) { return JSON.stringify({ error: { code, message } }); }

function failure(req: http.IncomingMessage, res: http.ServerResponse, e: unknown, where: string) {
  if (e instanceof ApiError) return sendJson(req, res, STATUS[e.code] ?? 400, errorBody(e.code, e.message));
  if (e instanceof BusyError || e instanceof StaleError) return sendJson(req, res, 503, errorBody("busy", e.message), { "Retry-After": "2" });
  console.error(`[error] ${where}`, e);
  return sendJson(req, res, 500, errorBody("server_error", "Something went wrong on the server. Please try again."));
}

/** Browser calls must carry our header and, when present, a same-site Origin. This blocks cross-site form posts. */
function csrfOk(req: http.IncomingMessage): boolean {
  if (req.headers["x-uh-client"] !== "web") return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const o = new URL(String(origin));
    const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "");
    if (o.host === host) return true;
    return !!config.publicUrl && new URL(config.publicUrl).host === o.host;
  } catch { return false; }
}

/** Valid sessions are remembered for 20 s so most calls skip one MySQL round trip. Logout and password changes clear it. */
const sessionCache = new Map<string, { userId: string; remember: boolean; until: number }>();

async function sessionContext(req: http.IncomingMessage): Promise<{ ctx: RequestContext; token: string | null }> {
  const base: RequestContext = { userId: null, remember: false, ip: clientIp(req), userAgent: String(req.headers["user-agent"] ?? "") };
  const token = parseCookies(req)["uh_sid"] ?? null;
  if (token && db) {
    const key = sha256(token);
    const hit = sessionCache.get(key);
    if (hit && hit.until > Date.now()) { base.userId = hit.userId; base.remember = hit.remember; }
    else {
      const s = await db.store.findSession(key);
      if (s) { base.userId = s.user_id; base.remember = s.remember; sessionCache.set(key, { userId: s.user_id, remember: s.remember, until: Date.now() + 20_000 }); }
      else sessionCache.delete(key);
    }
  }
  return { ctx: base, token };
}

// ---------- /api/rpc ----------
async function handleRpc(req: http.IncomingMessage, res: http.ServerResponse) {
  if (!csrfOk(req)) return sendJson(req, res, 403, errorBody("forbidden", "Request blocked."));
  if (!db || phase !== "ready") return sendJson(req, res, 503, errorBody("not_ready", phaseMessage));
  const ip = clientIp(req);
  if (apiLimit.take(ip)) return sendJson(req, res, 429, errorBody("rate_limit", "Too many requests. Please slow down."));
  let payload: { method?: unknown; input?: unknown };
  try { payload = JSON.parse((await readBody(req, 15 * 1024 * 1024)).toString("utf8")); } catch (e) {
    if (e instanceof ApiError) return failure(req, res, e, "rpc body");
    return sendJson(req, res, 400, errorBody("invalid_json", "The request is not valid JSON."));
  }
  const method = typeof payload.method === "string" ? payload.method : "";
  const fn = lookup(method);
  if (!fn) return sendJson(req, res, 404, errorBody("not_found", "Unknown API call."));
  const { ctx, token } = await sessionContext(req);
  if (!PUBLIC_METHODS.has(method) && !ctx.userId) return sendJson(req, res, 401, errorBody("unauthenticated", "Your session has ended. Please sign in again."));

  let loginKey = "";
  if (method === "auth.login") {
    const email = String((payload.input as { email?: unknown } | undefined)?.email ?? "").trim().toLowerCase();
    loginKey = `${ip}|${email}`;
    if (loginFailures.peek(loginKey)) return sendJson(req, res, 429, errorBody("rate_limit", "Too many sign-in attempts. Wait 15 minutes and try again."));
  }
  if (method === "inquiries.submit" && publicWrites.take(`inq|${ip}`)) return sendJson(req, res, 429, errorBody("rate_limit", "Too many requests from this address. Please try again later."));

  let json: string;
  try {
    json = await requestContext.run(ctx, () =>
      db!.run({ lock: !isReadOnly(method) }, async () => {
        const result = await fn(payload.input ?? undefined);
        return JSON.stringify({ result: result === undefined ? null : result });
      }),
    );
  } catch (e) {
    if (loginKey && e instanceof ApiError && (e.code === "invalid_credentials" || e.code === "inactive")) loginFailures.take(loginKey);
    return failure(req, res, e, method);
  }

  // Passwords changed or accounts disabled: end the affected sessions right away.
  if (method === "users.update") {
    const inp = payload.input as { id?: unknown; patch?: { password?: unknown; is_active?: unknown } } | undefined;
    if (typeof inp?.id === "string" && (inp.patch?.password || inp.patch?.is_active === false)) { await db.store.deleteUserSessions(inp.id); sessionCache.clear(); }
  } else if (method === "auth.changePassword" && ctx.userId) {
    { await db.store.deleteUserSessions(ctx.userId, token ? sha256(token) : undefined); sessionCache.clear(); }
  }

  const headers: Record<string, string | string[]> = {};
  if (ctx.newSession) {
    const raw = crypto.randomBytes(32).toString("base64url");
    await db.store.createSession(sha256(raw), ctx.newSession.userId, ctx.newSession.remember, config.sessionDays, ip, ctx.userAgent);
    headers["Set-Cookie"] = cookieHeader(req, raw, ctx.newSession.remember ? config.sessionDays * 86400 : null);
    if (loginKey) loginFailures.reset(loginKey);
    if (token) await db.store.deleteSession(sha256(token));
  } else if (ctx.endSession) {
    if (token) { await db.store.deleteSession(sha256(token)); sessionCache.delete(sha256(token)); }
    headers["Set-Cookie"] = cookieHeader(req, "", 0);
  }
  return sendJson(req, res, 200, json, headers);
}

// ---------- /api/upload (multipart) ----------
function parseMultipart(body: Buffer, boundary: string): { fields: Record<string, string>; files: Record<string, UploadedPart> } {
  const fields: Record<string, string> = {};
  const files: Record<string, UploadedPart> = {};
  const delim = Buffer.from(`--${boundary}`);
  let pos = body.indexOf(delim);
  while (pos !== -1) {
    const next = body.indexOf(delim, pos + delim.length);
    if (next === -1) break;
    let part = body.subarray(pos + delim.length, next);
    if (part.subarray(0, 2).toString() === "\r\n") part = part.subarray(2);
    if (part.subarray(part.length - 2).toString() === "\r\n") part = part.subarray(0, part.length - 2);
    const split = part.indexOf("\r\n\r\n");
    if (split !== -1) {
      const head = part.subarray(0, split).toString("utf8");
      const data = part.subarray(split + 4);
      const name = /name="([^"]*)"/i.exec(head)?.[1];
      const filename = /filename="([^"]*)"/i.exec(head)?.[1];
      if (name) { if (filename !== undefined) files[name] = { filename, data: Buffer.from(data) }; else fields[name] = data.toString("utf8"); }
    }
    pos = next;
  }
  return { fields, files };
}

async function handleUpload(req: http.IncomingMessage, res: http.ServerResponse) {
  if (!csrfOk(req)) return sendJson(req, res, 403, errorBody("forbidden", "Request blocked."));
  if (!db || phase !== "ready") return sendJson(req, res, 503, errorBody("not_ready", phaseMessage));
  const type = String(req.headers["content-type"] ?? "");
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(type);
  if (!type.startsWith("multipart/form-data") || !boundary) return sendJson(req, res, 400, errorBody("invalid_upload", "Send the file as multipart form data."));
  const ip = clientIp(req);
  let parsed: ReturnType<typeof parseMultipart>;
  try { parsed = parseMultipart(await readBody(req, config.maxUploadBytes * 2 + 65536), (boundary[1] ?? boundary[2])!); } catch (e) { return failure(req, res, e, "upload body"); }
  const { fields, files } = parsed;
  const file = files["file"];
  if (!file || !file.data.length) return sendJson(req, res, 400, errorBody("invalid_upload", "No file was sent."));
  if (file.data.length > config.maxUploadBytes) return sendJson(req, res, 413, errorBody("too_large", `The file must be ${Math.round(config.maxUploadBytes / 1048576)} MB or smaller.`));
  const { ctx } = await sessionContext(req);
  const bucket = fields["bucket"] ?? "inquiry-files";
  if (!ctx.userId) {
    if (bucket !== "inquiry-files" || fields["replace"]) return sendJson(req, res, 401, errorBody("unauthenticated", "Please sign in."));
    if (publicWrites.take(`up|${ip}`)) return sendJson(req, res, 429, errorBody("rate_limit", "Too many uploads from this address. Please try again later."));
  }
  try {
    const json = await requestContext.run(ctx, () =>
      db!.run({ lock: true }, async () => {
        if (fields["replace"]) {
          const old = replaceMedia(fields["replace"], file, files["original"], fields as UploadFields);
          return { record: JSON.stringify({ result: { ok: true } }), cleanup: old };
        }
        const record = upload(fields as UploadFields, file, files["original"]);
        return { record: JSON.stringify({ result: record }), cleanup: undefined };
      }),
    );
    if (json.cleanup) { removeStoredFile(json.cleanup.oldUrl); removeStoredFile(json.cleanup.oldOriginal); }
    return sendJson(req, res, 200, json.record);
  } catch (e) { return failure(req, res, e, "upload"); }
}

// ---------- files ----------
const MIME: Record<string, string> = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8", webmanifest: "application/manifest+json",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml", ico: "image/x-icon", avif: "image/avif",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", pdf: "application/pdf", map: "application/json", mp4: "video/mp4", webm: "video/webm",
};
const COMPRESSIBLE = new Set(["html", "js", "mjs", "css", "json", "txt", "xml", "svg", "map", "webmanifest"]);

function sendFile(req: http.IncomingMessage, res: http.ServerResponse, file: string, opts: { cache: string; extraHeaders?: Record<string, string> }): boolean {
  let stat: fs.Stats;
  try { stat = fs.statSync(file); } catch { return false; }
  if (!stat.isFile()) return false;
  const ext = path.extname(file).slice(1).toLowerCase();
  const accept = String(req.headers["accept-encoding"] ?? "");
  let target = file, encoding = "";
  if (COMPRESSIBLE.has(ext)) {
    if (/\bbr\b/.test(accept) && fs.existsSync(`${file}.br`)) { target = `${file}.br`; encoding = "br"; }
    else if (/\bgzip\b/.test(accept) && fs.existsSync(`${file}.gz`)) { target = `${file}.gz`; encoding = "gzip"; }
  }
  const tstat = target === file ? stat : fs.statSync(target);
  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}${encoding}"`;
  const headers: Record<string, string | number> = {
    "Content-Type": MIME[ext] ?? "application/octet-stream", "Cache-Control": opts.cache, ETag: etag, "Last-Modified": stat.mtime.toUTCString(),
    ...(opts.extraHeaders ?? {}),
  };
  if (COMPRESSIBLE.has(ext)) headers["Vary"] = "Accept-Encoding";
  if (encoding) headers["Content-Encoding"] = encoding;
  if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers); res.end(); return true; }
  headers["Content-Length"] = tstat.size;
  res.writeHead(200, headers);
  if (req.method === "HEAD") { res.end(); return true; }
  fs.createReadStream(target).on("error", () => res.destroy()).pipe(res);
  return true;
}

async function serveUpload(req: http.IncomingMessage, res: http.ServerResponse, pathname: string) {
  const m = /^\/uploads\/([a-z-]+)\/([a-f0-9]{32}\.[a-z]{2,4})$/.exec(pathname);
  if (!m || !(BUCKETS as string[]).includes(m[1]!)) return notFound(req, res);
  const bucket = m[1]!, name = m[2]!, ext = name.split(".")[1]!;
  if (!EXT_MIME[ext]) return notFound(req, res);
  const isPublic = PUBLIC_BUCKETS.has(bucket);
  if (!isPublic) {
    const { ctx } = await sessionContext(req);
    if (!ctx.userId) { res.writeHead(401, { "Content-Type": "text/plain" }); res.end("Sign in to open this file."); return; }
  }
  const extra: Record<string, string> = {};
  if (ext === "svg") extra["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";
  const ok = sendFile(req, res, path.join(config.uploadDir, bucket, name), { cache: isPublic ? "public, max-age=31536000, immutable" : "private, no-store", extraHeaders: extra });
  if (!ok) notFound(req, res);
}

function notFound(req: http.IncomingMessage, res: http.ServerResponse) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(req.method === "HEAD" ? undefined : "Not found");
}

function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, pathname: string) {
  let rel = pathname;
  try { rel = decodeURIComponent(pathname); } catch { return notFound(req, res); }
  if (rel.includes("\0")) return notFound(req, res);
  const root = config.staticDir;
  const abs = path.resolve(root, "." + path.posix.normalize("/" + rel));
  if (abs !== root && !abs.startsWith(root + path.sep)) return notFound(req, res);
  const isAsset = rel.startsWith("/assets/");
  const cache = isAsset ? "public, max-age=31536000, immutable" : /\.(html)$/.test(abs) ? "no-cache" : "public, max-age=3600";
  if (path.extname(abs) && sendFile(req, res, abs, { cache })) return;
  if (path.extname(rel)) return notFound(req, res); // a missing file with an extension is a real 404
  // Single page app: every other path is handled by the router in index.html
  if (!sendFile(req, res, path.join(root, "index.html"), { cache: "no-cache" })) {
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("The website files are missing. Upload the 'public' folder next to app.js.");
  }
}

// ---------- dynamic files ----------
async function handleSitemap(req: http.IncomingMessage, res: http.ServerResponse) {
  if (!db || phase !== "ready") return serveStatic(req, res, "/sitemap.xml");
  try {
    const xml = await requestContext.run({ userId: null, remember: false, ip: clientIp(req), userAgent: "" }, () =>
      db!.run({ lock: false }, () => serverApi["sitemap"]!["xml"]!() as Promise<string>),
    );
    res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" });
    res.end(req.method === "HEAD" ? undefined : xml);
  } catch (e) { console.error("[sitemap]", e); serveStatic(req, res, "/sitemap.xml"); }
}

function handleRobots(req: http.IncomingMessage, res: http.ServerResponse) {
  const origin = config.publicUrl || `${isHttps(req) ? "https" : "http"}://${req.headers.host}`;
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" });
  res.end(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
}

// ---------- router ----------
const server = http.createServer((req, res) => {
  securityHeaders(req, res);
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = url.pathname;
  const run = async () => {
    if (p === "/api/health") {
      const ok = phase === "ready";
      return sendJson(req, res, ok ? 200 : 503, JSON.stringify({ ok, phase, message: ok ? "ok" : phaseMessage }));
    }
    if (req.method === "POST" && p === "/api/rpc") return handleRpc(req, res);
    if (req.method === "POST" && p === "/api/upload") return handleUpload(req, res);
    if (p.startsWith("/api/")) return sendJson(req, res, 404, errorBody("not_found", "Unknown API address."));
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { Allow: "GET, HEAD, POST" }); res.end(); return; }
    if (p === "/sitemap.xml") return handleSitemap(req, res);
    if (p === "/robots.txt") return handleRobots(req, res);
    if (p.startsWith("/uploads/")) return serveUpload(req, res, p);
    return serveStatic(req, res, p);
  };
  run().catch((e) => failure(req, res, e, `${req.method} ${p}`));
});
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
server.requestTimeout = 120_000;

// ---------- boot ----------
async function boot(): Promise<void> {
  const missing = missingDbConfig();
  if (missing.length) { phase = "needs_config"; phaseMessage = `Missing settings: ${missing.join(", ")}. Add them in cPanel > Setup Node.js App > Environment variables.`; log(`[boot] ${phaseMessage}`); return; }
  try {
    const store = new MysqlStore({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.pass, database: config.db.name });
    await store.ping();
    const runtime = new DbRuntime(store);
    const result = await installIfNeeded(runtime);
    if (result === "needs_admin") {
      phase = "needs_admin"; phaseMessage = "First start needs ADMIN_EMAIL and ADMIN_PASSWORD (at least 8 characters) in the Node.js app settings.";
      return;
    }
    if (result === "existing") await runtime.start();
    db = runtime;
    phase = "ready"; phaseMessage = "ok";
    log(`[boot] ready (${result})`);
    setInterval(() => { store.purgeExpiredSessions().catch(() => undefined); }, 60 * 60_000).unref();
  } catch (e) {
    phase = "error";
    phaseMessage = `Cannot reach the database: ${(e as { code?: string }).code ?? (e as Error).message}. Check DB_HOST, DB_NAME, DB_USER and DB_PASS.`;
    console.error("[boot] failed", e);
    setTimeout(() => { phase = "starting"; boot().catch(() => undefined); }, 15_000).unref();
  }
}

async function main() {
  if (await runCli(process.argv.slice(2))) return;
  server.listen(config.port, config.host, () => log(`[server] listening on ${config.host}:${config.port}`));
  boot().catch((e) => console.error(e));
  const stop = () => { server.close(); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
main().catch((e) => { console.error(e); process.exit(1); });
