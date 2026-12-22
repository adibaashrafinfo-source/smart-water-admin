import type { CmsObject } from '@/api/cms-types';
export const inquiryStatuses = ['new', 'in_progress', 'converted', 'spam'] as const;
export function collectionError(collection: string, row: CmsObject, siblings: CmsObject[]): string | null {
  const title = String(row[collection === 'cms_brands' ? 'name' : 'title'] ?? '').trim();
  if (!title) return 'A name or title is required.';
  if (['cms_catalog_categories', 'cms_catalog_items', 'cms_projects', 'cms_industries'].includes(collection)) {
    const slug = String(row['slug'] ?? '');
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return 'Use a lowercase URL slug with letters, numbers and hyphens.';
    if (siblings.some(r => r['id'] !== row['id'] && r['slug'] === slug)) return 'This URL slug is already in use.';
  }
  for (const key of ['image', 'logo', 'cover_image', 'project_image']) {
    const image = row[key] as CmsObject | undefined;
    if (image?.['url'] && !String(image['alt'] ?? '').trim()) return 'Image alt text is required.';
  }
  for (const image of (row['gallery'] ?? []) as CmsObject[]) if (image['url'] && !String(image['alt'] ?? '').trim()) return 'Gallery image alt text is required.';
  return null;
}
export function seoWarning(title: string, description: string): string[] {
  return [title.length < 30 || title.length > 60 ? 'Title: aim for 30–60 characters' : '', description.length < 70 || description.length > 160 ? 'Description: aim for 70–160 characters' : ''].filter(Boolean);
}
export function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return `"${(/^[\s]*[=+@-]/.test(text) ? "'" : '') + text.replace(/"/g, '""')}"`;
}
export function xmlEscape(value: string): string { return value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c] ?? c)); }