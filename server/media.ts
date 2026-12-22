// Uploaded files live on this hosting account: <app>/storage/uploads/<bucket>/<random>.<ext>.
// The database only stores the record (url, size, alt text...), exactly like the browser demo did.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { attachmentError } from "../src/lib/rules/inquiries";
import { cmsUploadError } from "../src/lib/rules/cms";
import { transaction, load } from "../src/api/mock/db";
import { ApiError } from "../src/api/mock/model";
import { requireRoles } from "../src/api/mock/util";
import { cmsStore } from "../src/api/mock/cms";
import { mediaUsage } from "../src/api/mock/media";
import type { CmsMediaRecord, CmsObject } from "../src/api/cms-types";
import { config } from "./config";

export type Bucket = "inquiry-files" | "cms-media" | "product-images" | "documents";
export const BUCKETS: Bucket[] = ["inquiry-files", "cms-media", "product-images", "documents"];
/** Buckets that anyone may open by URL. The others need a signed-in session. */
export const PUBLIC_BUCKETS = new Set<string>(["cms-media", "product-images"]);

export interface UploadedPart { filename: string; data: Buffer }

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg", "application/pdf": "pdf",
};
export const EXT_MIME: Record<string, string> = Object.fromEntries(Object.entries(MIME_EXT).map(([m, e]) => [e, m]));

/** Decide the real type from the first bytes. The browser-supplied type is never trusted. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (buf.subarray(0, 3).toString("latin1") === "GIF") return "image/gif";
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  const text = buf.toString("utf8", 0, Math.min(buf.length, 300_000)).toLowerCase();
  const head = text.trimStart().slice(0, 512);
  const looksSvg = head.startsWith("<svg") || ((head.startsWith("<?xml") || head.startsWith("<!doctype svg") || head.startsWith("<!--")) && text.includes("<svg"));
  if (!looksSvg) return null;
  // Scripts, event handlers and embedded documents are refused. Uploads are also served with a sandboxing CSP.
  if (/<script|<foreignobject|javascript:|\son[a-z]+\s*=|<iframe|<embed|<object|<animate|<set\s/.test(text)) return null;
  return "image/svg+xml";
}

const rand = () => randomBytes(16).toString("hex");

function writeFile(bucket: Bucket, name: string, data: Buffer): string {
  const dir = path.join(config.uploadDir, bucket);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), data, { mode: 0o640 });
  return `/uploads/${bucket}/${name}`;
}

export function removeStoredFile(url: string | undefined) {
  if (!url || !url.startsWith("/uploads/")) return;
  const rel = url.slice("/uploads/".length);
  const abs = path.resolve(config.uploadDir, rel);
  if (!abs.startsWith(path.resolve(config.uploadDir) + path.sep)) return; // never leave the upload folder
  try { fs.unlinkSync(abs); } catch { /* already gone */ }
}

const num = (v: string | undefined) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n) : 0; };

export interface UploadFields { bucket?: string; alt?: string; tags?: string; folder?: string; width?: string; height?: string; replace?: string }

export function upload(fields: UploadFields, file: UploadedPart, original?: UploadedPart): CmsMediaRecord {
  const bucket = (BUCKETS as string[]).includes(fields.bucket ?? "") ? (fields.bucket as Bucket) : "inquiry-files";
  const mime = sniffMime(file.data);
  if (!mime) throw new ApiError("invalid_attachment", "This file type is not allowed.");
  const filename = (file.filename || "file").replace(/[\\/\0]/g, "_").slice(0, 150);
  const size = file.data.length;

  if (bucket === "product-images" || bucket === "documents") {
    const u = requireRoles(bucket === "documents" ? ["admin", "store_manager", "accounts", "sales_manager", "sales_executive", "engineer"] : ["admin", "store_manager", "accounts"]);
    if (bucket === "product-images" && !["image/jpeg", "image/png", "image/webp"].includes(mime)) throw new ApiError("invalid_attachment", "Use a JPG, PNG or WebP image.");
    if (bucket === "documents" && !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(mime)) throw new ApiError("invalid_attachment", "Use a PDF, JPG, PNG or WebP file.");
    if (size > 10 * 1024 * 1024) throw new ApiError("invalid_attachment", "The file must be 10 MB or smaller.");
    const id = `media-${rand().slice(0, 16)}`;
    const url = writeFile(bucket, `${rand()}.${MIME_EXT[mime]}`, file.data);
    const record: CmsMediaRecord = { id, url, alt: filename, bucket, filename, mime_type: mime, size_bytes: size, width: num(fields.width), height: num(fields.height), tags: [], folder: bucket, uploaded_by: u.full_name, created_at: new Date().toISOString() };
    try {
      transaction((db) => { ((db["product_media"] as CmsMediaRecord[] | undefined) ?? ((db["product_media"] = []) as CmsMediaRecord[])).push(record); });
    } catch (e) { removeStoredFile(url); throw e; }
    return record;
  }

  const cms = bucket === "cms-media";
  const user = cms ? requireRoles(["admin", "content_editor"]) : null;
  const alt = fields.alt ?? "";
  const err = cms
    ? cmsUploadError({ type: mime, size }, alt) ?? (mime === "application/pdf" ? "Choose an image." : null)
    : attachmentError({ name: filename, type: mime, size });
  if (err) throw new ApiError("invalid_attachment", err);
  if (!cms && !["application/pdf", "image/jpeg", "image/png"].includes(mime)) throw new ApiError("invalid_attachment", "Choose a PDF, JPG or PNG file.");

  const id = `media-${rand().slice(0, 16)}`;
  const url = writeFile(bucket, `${rand()}.${MIME_EXT[mime]}`, file.data);
  let original_url: string | undefined;
  if (cms && original && original.data.length && original.data.length <= 15 * 1024 * 1024) {
    const om = sniffMime(original.data);
    if (om && om !== "application/pdf") original_url = writeFile(bucket, `${rand()}.${MIME_EXT[om]}`, original.data);
  }
  let tags: string[] = [];
  try { const parsed: unknown = JSON.parse(fields.tags || "[]"); if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === "string").slice(0, 20); } catch { /* ignore bad tags */ }
  const record: CmsMediaRecord = {
    id, url, alt: alt || filename, bucket, filename, mime_type: mime, size_bytes: size, width: num(fields.width), height: num(fields.height),
    tags, folder: fields.folder ?? "", uploaded_by: user ? user.full_name : "Website visitor", created_at: new Date().toISOString(),
    ...(original_url ? { original_url } : {}),
  };
  try {
    if (cms) cmsStore();
    transaction((db) => { if (cms) db.cms?.media.push(record); else (db.inquiry_media ??= []).push(record); });
  } catch (e) { removeStoredFile(url); removeStoredFile(original_url); throw e; }
  return record;
}

export function replaceMedia(id: string, file: UploadedPart, original: UploadedPart | undefined, fields: UploadFields) {
  requireRoles(["admin", "content_editor"]);
  const m = cmsStore().media.find((x) => x.id === id);
  if (!m) throw new ApiError("not_found", "Image not found.");
  const mime = sniffMime(file.data);
  if (!mime || mime === "application/pdf") throw new ApiError("invalid_image", "Choose an image.");
  const err = cmsUploadError({ type: mime, size: file.data.length }, m.alt);
  if (err) throw new ApiError("invalid_image", err);
  const oldUrl = m.url, oldOriginal = m.original_url;
  const url = writeFile("cms-media", `${rand()}.${MIME_EXT[mime]}`, file.data);
  let original_url: string | undefined;
  if (original?.data.length) { const om = sniffMime(original.data); if (om && om !== "application/pdf") original_url = writeFile("cms-media", `${rand()}.${MIME_EXT[om]}`, original.data); }
  try {
    transaction((db) => {
      if (!db.cms) return;
      const rewrite = (v: unknown): void => {
        if (!v || typeof v !== "object") return;
        for (const [k, value] of Object.entries(v)) { if (k === "url" && value === oldUrl) (v as CmsObject)[k] = url; else rewrite(value); }
      };
      rewrite(db.cms); rewrite(db.catalog);
      const row = db.cms.media.find((x) => x.id === id);
      if (row) Object.assign(row, { url, width: num(fields.width), height: num(fields.height), size_bytes: file.data.length, mime_type: mime, revision: (row.revision ?? 0) + 1, ...(original_url ? { original_url } : {}) });
    });
  } catch (e) { removeStoredFile(url); removeStoredFile(original_url); throw e; }
  return { oldUrl, oldOriginal: original_url ? oldOriginal : undefined };
}

/** Server versions of the media calls that do not carry a file. */
export const mediaApi = {
  async list({ filters = {} }: { filters?: { q?: string; type?: string; folder?: string } } = {}) {
    requireRoles(["admin", "content_editor"]);
    return structuredClone(
      cmsStore().media
        .filter((m) => !filters.q || `${m.filename} ${m.alt} ${m.tags?.join(" ")}`.toLowerCase().includes(filters.q.toLowerCase()))
        .filter((m) => !filters.type || m.mime_type?.includes(filters.type))
        .filter((m) => !filters.folder || m.folder === filters.folder)
        .map((m) => ({ ...m, used_in: mediaUsage(m.id) })),
    );
  },
  async update({ id, patch }: { id: string; patch: Partial<CmsMediaRecord> }) {
    requireRoles(["admin", "content_editor"]);
    if (patch.alt !== undefined && !patch.alt.trim()) throw new ApiError("alt_required", "Alt text is required.");
    const safe: Partial<CmsMediaRecord> = {};
    for (const k of ["alt", "tags", "folder", "focal_x", "focal_y"] as const) if (k in patch) (safe as Record<string, unknown>)[k] = patch[k];
    transaction((db) => { const m = db.cms?.media.find((x) => x.id === id); if (m) Object.assign(m, safe); });
    return { ok: true };
  },
  async remove({ id }: { id: string }) {
    requireRoles(["admin", "content_editor"]);
    const used = mediaUsage(id);
    if (used.length) throw new ApiError("media_in_use", `Used in: ${used.join(", ")}`);
    const row = cmsStore().media.find((m) => m.id === id);
    transaction((db) => { if (db.cms) db.cms.media = db.cms.media.filter((m) => m.id !== id); });
    removeStoredFile(row?.url);
    removeStoredFile(row?.original_url);
    return { ok: true };
  },
  async resolve({ url }: { url: string }) { return url; },
};

export function _loadForTests() { return load(); }
