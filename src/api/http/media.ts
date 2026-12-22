// File uploads for the real backend: resize/clean images in the browser, then send multipart to /api/upload.
// The server checks the real file type again and stores the file on the hosting account.
import DOMPurify from "dompurify";
import { attachmentError } from "@/lib/rules/inquiries";
import { cmsUploadError } from "@/lib/rules/cms";
import { ApiError } from "../mock/model";
import type { CmsMediaRecord } from "../cms-types";

type Bucket = "inquiry-files" | "cms-media" | "product-images" | "documents";
export interface UploadOptions { bucket: Bucket; alt?: string; tags?: string[]; folder?: string }

async function processImage(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  if (file.type === "image/svg+xml") {
    const safe = DOMPurify.sanitize(await file.text(), { USE_PROFILES: { svg: true, svgFilters: true }, FORBID_TAGS: ["foreignObject", "script"], FORBID_ATTR: ["style"] });
    return { blob: new Blob([safe], { type: "image/svg+xml" }), width: 0, height: 0 };
  }
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); } catch { throw new ApiError("image_processing", "This image could not be read. Try a JPG, PNG or WebP file."); }
  const scale = Math.min(1, 2400 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ApiError("image_processing", "Could not process image.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Image conversion failed."))), "image/webp", 0.82));
  return { blob, width: canvas.width, height: canvas.height };
}

async function send(form: FormData): Promise<CmsMediaRecord & { ok?: boolean }> {
  let res: Response;
  try { res = await fetch("/api/upload", { method: "POST", credentials: "same-origin", headers: { "X-UH-Client": "web" }, body: form }); }
  catch { throw new ApiError("network", "Cannot reach the server. Check your internet connection and try again."); }
  let body: { result?: CmsMediaRecord & { ok?: boolean }; error?: { code?: string; message?: string } } | null = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || body?.error || !body?.result) throw new ApiError(body?.error?.code ?? "upload_failed", body?.error?.message ?? "The upload failed. Please try again.");
  return body.result;
}

export async function uploadFile(file: File, options: UploadOptions = { bucket: "inquiry-files" }): Promise<CmsMediaRecord> {
  const { bucket } = options;
  // Same checks as the demo so people get the message instantly.
  if (bucket === "cms-media") { const e = cmsUploadError(file, options.alt ?? ""); if (e) throw new ApiError("invalid_attachment", e); }
  else if (bucket === "inquiry-files") { const e = attachmentError(file); if (e) throw new ApiError("invalid_attachment", e); }
  else if (bucket === "product-images" && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ApiError("invalid_attachment", "Use a JPG, PNG or WebP image.");
  else if (bucket === "documents" && !["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ApiError("invalid_attachment", "Use a PDF, JPG, PNG or WebP file.");
  if (file.size > 10 * 1024 * 1024 && bucket !== "cms-media") throw new ApiError("invalid_attachment", "The file must be 10 MB or smaller.");

  const resize = bucket === "cms-media" || bucket === "product-images";
  const processed = resize ? await processImage(file) : { blob: file as Blob, width: 0, height: 0 };
  const form = new FormData();
  form.set("bucket", bucket);
  form.set("alt", options.alt ?? "");
  form.set("tags", JSON.stringify(options.tags ?? []));
  form.set("folder", options.folder ?? "");
  form.set("width", String(processed.width));
  form.set("height", String(processed.height));
  form.set("file", processed.blob, file.name);
  if (bucket === "cms-media") form.set("original", file, file.name);
  return send(form);
}

export async function replaceFile({ id, file }: { id: string; file: File }): Promise<{ ok: true }> {
  const e = cmsUploadError(file, "replacement");
  if (e && e !== "Alt text is required.") throw new ApiError("invalid_image", e);
  const processed = await processImage(file);
  const form = new FormData();
  form.set("bucket", "cms-media");
  form.set("replace", id);
  form.set("width", String(processed.width));
  form.set("height", String(processed.height));
  form.set("file", processed.blob, file.name);
  form.set("original", file, file.name);
  await send(form);
  return { ok: true };
}
