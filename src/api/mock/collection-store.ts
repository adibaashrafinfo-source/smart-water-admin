import { cmsStore } from './cms';
import { buildCatalogSeed } from './catalog';
import { load, transaction } from './db';
import { ApiError } from './model';
import type { CmsObject } from '../cms-types';
import defaultSite from '@/content/default-site.json';
export const collectionNames = ['cms_catalog_categories','cms_catalog_items','cms_industries','cms_brands','cms_projects'];
export function collectionRows(collection: string): CmsObject[] {
 if (!collectionNames.includes(collection)) throw new ApiError('invalid_collection','Unknown collection.');
 const store = cmsStore();
 if (!store.collections) transaction(db => {
  if (!db.cms) return;
  // Only seed from published content; never derive public collections from drafts.
  const sections = db.cms.pages.flatMap(p => p.published_snapshot?.sections ?? []);
  type Card = { title?: string; text?: string; icon?: string; image?: unknown; name?: string; group?: string; category?: string };
  const grid = (sections.find(s => s.type === 'industry_grid')?.content as { cards?: Card[] } | undefined)?.cards ?? [];
  const industries = sections.find(s => s.type === 'industry_cards')?.content.items ?? grid.map(c => ({ title: c.title ?? '', text: c.text, icon: c.icon, image: c.image }));
  const explorer = (sections.find(s => s.type === 'brand_explorer')?.content as { brands?: Card[] } | undefined)?.brands ?? [];
  const legacyGroups = sections.find(s => s.type === 'brand_groups')?.content.groups;
  const groups = legacyGroups ?? [...new Set(explorer.map(b => b.group ?? 'Others'))].map(title => ({ title, brands: explorer.filter(b => (b.group ?? 'Others') === title).map(b => b.name ?? '') }));
  const projects = sections.find(s => s.type === 'project_grid')?.content.items ?? [];
  db.cms.collections = {
   cms_industries: industries.map((i,n) => ({...i,id:`industry-${n}`,sort:n,visible:true})),
   cms_brands: groups.flatMap(g => g.brands.map((name,n) => ({id:`brand-${name}`,name,group:g.title,sort:n,visible:true}))),
   cms_projects: projects.map((p,n) => ({...p,id:p.slug ?? `project-${n}`,cover_image:p.image,sort:n,visible:true,is_sample:true,featured:n<3,seo:{title:`${p.title} | Smart Water & Technologies`,description:`${p.category} water treatment project in ${p.location}.`}})),
  };
 });
 // Enrich older sector rows without overwriting edits or resurrecting removed records.
 if (collection === 'cms_industries' && load()['industry_detail_version'] !== 1) transaction(db => {
  const seed = defaultSite.pages.find(p => p.id === 'industries')?.sections?.find(s => s.type === 'industry_grid')?.content;
  const cards = (seed as unknown as {cards?: CmsObject[]})?.cards ?? [];
  for (const row of db.cms?.collections?.['cms_industries'] ?? []) {
    const next = cards.find(c => c['title'] === row['title']);
    const fallbackSlug = String(row['title']).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!row['slug']) row['slug'] = next?.['slug'] ?? fallbackSlug;
    for (const key of ['body','gallery','requirements','solutions','project_title','project_text','project_image','project_facts','is_sample','seo']) if (row[key] === undefined && next?.[key] !== undefined) row[key] = structuredClone(next[key]);
  }
  db['industry_detail_version'] = 1;
 });
 if (!load().catalog) transaction(db => {db.catalog=buildCatalogSeed();});
 const db = load();
 const rows = collection === 'cms_catalog_categories' ? db.catalog?.categories : collection === 'cms_catalog_items' ? db.catalog?.items : db.cms?.collections?.[collection];
 return (rows ?? []) as unknown as CmsObject[];
}