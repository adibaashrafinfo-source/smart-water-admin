// One HTML sanitiser for CMS rich text. Browser: DOMPurify. cPanel server: sanitize-html (registered by server/).
import DOMPurify from "dompurify";

let serverSanitizer: ((html: string) => string) | null = null;
export function setHtmlSanitizer(fn: (html: string) => string) {
  serverSanitizer = fn;
}

export function sanitizeHtml(html: string): string {
  if (serverSanitizer) return serverSanitizer(html);
  if (typeof DOMPurify.sanitize === "function") {
    return DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS: ["style", "iframe"], FORBID_ATTR: ["style"] }) as string;
  }
  return html.replace(/<[^>]*>/g, "");
}
