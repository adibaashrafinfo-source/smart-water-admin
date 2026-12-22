import type { CmsPageRecord } from '@/api/cms-types';
import type { PublishedPage } from '@/api/public-types';
export const CMS_VERSION_LIMIT = 20;
export function pageStatus(page: CmsPageRecord) { return !page.published_snapshot ? 'Draft' as const : JSON.stringify(page.draft) === JSON.stringify(page.published_snapshot) ? 'Published' as const : 'Has unpublished changes' as const; }
export function slugError(slug: string, existing: string[], original?: string) { if (!/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/.test(slug) || slug.startsWith('/admin')) return 'Use a public URL with lowercase letters, numbers and hyphens.'; if (slug !== original && existing.includes(slug)) return 'This URL already exists.'; return null; }
export function canUnpublish(slug: string) { return slug !== '/'; }
export function cmsUploadError(file: { type: string; size: number }, alt: string) { if (!alt.trim()) return 'Alt text is required.'; if (file.size > 5 * 1024 * 1024) return 'CMS images must be 5 MB or smaller.'; if (!['image/jpeg','image/png','image/webp','image/svg+xml'].includes(file.type)) return 'Choose a JPG, PNG, WebP or SVG image.'; return null; }
export function stripInternal<T>(value: T): T { if (Array.isArray(value)) return value.map(stripInternal) as T; if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([k]) => !['notify_email','inquiry_notify_emails','internal'].includes(k)).map(([k,v]) => [k,stripInternal(v)])) as T; return value; }
export function publishError(page: PublishedPage): string | null {
 if (!page.page.title.trim()) return 'Page title is required.';
 function check(v: unknown): boolean { if (!v || typeof v !== 'object') return false; if (Array.isArray(v)) return v.some(check); const o = v as Record<string,unknown>; return ('url' in o && typeof o['url'] === 'string' && Boolean(o['url']) && !o['decorative'] && !String(o['alt'] ?? '').trim()) || Object.values(o).some(check); }
 if (check(page.sections)) return 'Every image needs alt text before publishing.';
 return null;
}
