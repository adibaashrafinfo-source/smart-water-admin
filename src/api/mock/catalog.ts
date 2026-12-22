import defaultSite from '@/content/default-site.json';
import type { CatalogStore, CatalogItem, PublicProject } from '../catalog-types';
import { load, save } from './db';
import { publicCollections } from './public-collections';
import { ApiError } from './model';
import { compact } from './compact';
import { delay } from './util';
import type { ImageField } from '../public-types';

export function buildCatalogSeed(): CatalogStore {
  const seed = defaultSite.pages.find(p => p.id === 'product-category')?.seed_categories ?? [];
  const categories = seed.map((c, sort) => ({ id: `cat-${c.slug}`, slug: c.slug, title: c.title, intro: c.intro, image: c.items[0]?.image, visible: true, sort, seo: { title: `${c.title} | Smart Water & Technologies`, description: c.intro } }));
  const items: CatalogItem[] = seed.flatMap((c) => c.items.map((i, sort) => ({ id: `item-${i.slug}`, category_id: `cat-${c.slug}`, category_slug: c.slug, category_title: c.title, slug: i.slug, title: i.title, summary: 'summary' in i ? i.summary : '', body: 'body' in i ? i.body : '', extra_blocks: 'extra' in i ? i.extra : [], specs: 'specs' in i ? i.specs : [], applications: 'applications' in i ? i.applications : [], accessories: 'accessories' in i ? i.accessories : [], brands: 'brands' in i ? i.brands : ('brands' in c ? c.brands : []), image: i.image, gallery: [], visible: true, sort, seo: { title: `${i.title} | Smart Water & Technologies`, description: ('summary' in i ? i.summary : '') || `${i.title}. Technical selection and supply from Smart Water & Technologies in Bangladesh.` } })));
  return { categories, items };
}
function store(): CatalogStore { const db = load(); if (!db.catalog) { db.catalog = buildCatalogSeed(); save(db); } return db.catalog; }
function visibleItems(category?: string, slug?: string): CatalogItem[] {
  const data = store();
  const allowed = data.categories.filter(c => c.visible === true && (!category || c.slug === category || c.id === category));
  const rows = data.items.filter(i => i.visible === true && allowed.some(c => c.id === i.category_id) && (!slug || i.slug === slug));
  const inventory = load()['products'] as { id: string; name: string; slug?: string; category_id?: string; website_category?: string; website_title?: string; website_text?: string; show_on_website?: boolean; is_active?: boolean; description?: string; image?: ImageField }[] | undefined;
  for (const p of inventory ?? []) {
    const c = allowed.find(c => c.id === p.category_id || c.slug === p.website_category);
    if (!c || !p.show_on_website || p.is_active === false || rows.some(i => i.product_id === p.id)) continue;
    const itemSlug = p.slug ?? p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (slug && slug !== itemSlug) continue;
    rows.push({ id: `inventory-${p.id}`, product_id: p.id, category_id: c.id, category_slug: c.slug, category_title: c.title, slug: itemSlug, title: p.website_title ?? p.name, summary: p.website_text ?? p.description ?? '', image: p.image, visible: true, seo: { title: `${p.name} | Smart Water & Technologies`, description: p.description ?? p.name } });
  }
  // Explicit public projection: never send arbitrary stored pricing/cost fields.
  return rows.sort((a,b)=>(a.sort ?? 0)-(b.sort ?? 0)).map(i => {const c=data.categories.find(c=>c.id===i.category_id);return compact({ id: i.id, category_id: i.category_id, category_slug: c?.slug ?? i.category_slug, category_title: c?.title ?? i.category_title, slug: i.slug, title: i.title, summary: i.summary, body: i.body, extra_blocks: i.extra_blocks, specs: i.specs, applications: i.applications, accessories: i.accessories, brands: i.brands, image: i.image, gallery: i.gallery, product_id: i.product_id, visible: i.visible, seo: i.seo, sort: i.sort });});
}
export const catalog = {
  async categories(input: { category?: string } = {}) { await delay(); return structuredClone(store().categories.filter(c => c.visible === true && (!input.category || c.slug === input.category)).sort((a,b) => (a.sort ?? 0) - (b.sort ?? 0))); },
  async items(input: { category?: string; slug?: string } = {}) { await delay(); return structuredClone(visibleItems(input.category, input.slug)); },
  async item(input: { category?: string; slug: string }) { await delay(); const item = visibleItems(input.category, input.slug)[0]; if (!item) throw new ApiError('not_found', 'This product is not available.'); return structuredClone(item); },
};
export const publicProjects = {
  async list(): Promise<PublicProject[]> {
    return publicCollections.projects();
  },
  async get({ slug }: { slug: string }) { const project = (await publicProjects.list()).find(p => p.slug === slug); if (!project) throw new ApiError('not_found', 'This project is not available.'); return project; },
};
