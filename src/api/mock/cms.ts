import defaultSite from '@/content/default-site.json';
import mediaMetadata from '@/content/media-metadata.json';
import type { CmsSeed, ImageField, PublishedPage, PublishedSettings, PublicSection, ContentItem } from '../public-types';
import { load, save } from './db';
import { ApiError } from './model';
import { delay } from './util';
import { stripInternal } from '@/lib/rules/cms';
import { premiumMedia } from '@/content/premium-media';

/** Finds every image object ({ url, alt }) anywhere inside a section, including nested cards and offices. */
function collectImages(value: unknown, out: ImageField[] = []): ImageField[] {
  if (Array.isArray(value)) value.forEach(v => collectImages(v, out));
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o['url'] === 'string' && 'alt' in o && !o['decorative']) out.push(o as unknown as ImageField);
    else Object.values(o).forEach(v => collectImages(v, out));
  }
  return out;
}
const REDESIGNED_PAGES = ['home', 'about', 'products', 'brands', 'industries', 'contact'];

export function buildCmsSeed(): CmsSeed {
  const resolved = JSON.parse(JSON.stringify(defaultSite, (key, value: unknown) => key === 'url' && typeof value === 'string' ? premiumMedia[value] ?? value : value)) as typeof defaultSite;
  const { site, navigation } = resolved;
  const settings: PublishedSettings = {
    site: structuredClone(site),
    header: { top_bar: navigation.top_bar, header: navigation.header, header_cta: navigation.header_cta, ui: navigation.ui },
    footer: { footer_groups: navigation.footer_groups, footer_bottom: navigation.footer_bottom, about_text: navigation.footer_about },
  };
  const projectPage = defaultSite.pages.find(p => p.id === 'projects');
  const projects = projectPage?.sections?.find(s => s.type === 'project_grid');
  const projectItems = projects && 'items' in projects.content ? projects.content.items as ContentItem[] : [];
  const pages = resolved.pages.map(p => {
    const sections = structuredClone(p.sections ?? []) as PublicSection[];
    for (const section of sections) {
      if (section.content.reuse) {
        const source = defaultSite.pages.map(p => (p.sections ?? []) as PublicSection[]).flat().find(s => s.id === section.content.reuse);
        if (source) section.content = { ...structuredClone(source.content) as PublicSection['content'], ...section.content };
      }
      if (section.type === 'project_cards') section.content.items = structuredClone(projectItems.slice(0, 3));
    }
    const snapshot: PublishedPage = {
      page: { id: p.id, slug: p.slug, title: p.title }, sections,
      seo: { title: p.title + site.seo_defaults.title_suffix, description: ('seo' in p && p.seo && 'description' in p.seo ? p.seo.description : undefined) ?? site.seo_defaults.description },
    };
    return { id: p.id, slug: p.slug, is_core: true, draft: structuredClone(snapshot), published_snapshot: snapshot, versions: [{ id: `seed-${p.id}`, version_no: 1, snapshot: structuredClone(snapshot), note: 'Initial website content', published_at: '2026-11-09T00:00:00Z', published_by: 'System' }] };
  });
  const media = pages.flatMap(p => p.draft.sections.flatMap(s => collectImages(s))).concat(defaultSite.pages.find(p => p.id === 'product-category')?.seed_categories?.flatMap(c => c.items.map(i => i.image)) ?? []).filter(i => i.url).map(i => ({ ...i, ...(mediaMetadata as Record<string, { width: number; height: number; size_bytes: number; mime_type: string; filename: string }>)[i.url ?? ''], id: i.slot ?? i.url ?? '', url: i.url ?? '', bucket: 'cms-media' }));
  return { pages, settings: { draft: structuredClone(settings), published_snapshot: settings }, media };
}

export function cmsStore(): CmsSeed {
  const db = load();
  if (!db.cms) { db.cms = buildCmsSeed(); save(db); }
  // Upgrade untouched Prompt 2 snapshots without resetting users or CMS drafts.
  if (![3, 4, 5, 6, 7].includes(db['public_seed_version'] as number)) {
    const fresh = buildCmsSeed();
    db.cms.settings.published_snapshot.header.ui = { ...fresh.settings.published_snapshot.header.ui, ...db.cms.settings.published_snapshot.header.ui };
    db.cms.settings.draft.header.ui = { ...fresh.settings.draft.header.ui, ...db.cms.settings.draft.header.ui };
    for (const media of fresh.media) if (!db.cms.media.some(m => m.id === media.id)) db.cms.media.push(media);
    for (const p of db.cms.pages) {
      const seed = fresh.pages.find(s => s.id === p.id);
      if (!seed || !p.published_snapshot) continue;
      for (const section of p.published_snapshot.sections) {
        const next = seed.published_snapshot?.sections.find(s => s.id === section.id);
        if (!next) continue;
        if (section.content.reuse || ['industry_cards', 'project_grid'].includes(section.type)) section.content = structuredClone(next.content);
        if (next.images && section.images?.some(i => !i.url)) section.images = structuredClone(next.images);
      }
    }
    db['public_seed_version'] = 3; save(db);
  }
  // Website design match: replace the six redesigned pages and the header/footer once, keeping history.
  if (db['public_seed_version'] === 3) {
    const fresh = buildCmsSeed();
    for (const id of REDESIGNED_PAGES) {
      const seed = fresh.pages.find(p => p.id === id), page = db.cms.pages.find(p => p.id === id);
      if (!seed?.published_snapshot) continue;
      if (!page) { db.cms.pages.push(seed); continue; }
      page.draft = structuredClone(seed.published_snapshot); page.published_snapshot = structuredClone(seed.published_snapshot);
      page.versions = [{ id: `seed-design-${id}`, version_no: (page.versions?.[0]?.version_no ?? 1) + 1, snapshot: structuredClone(seed.published_snapshot), note: 'Website design match', published_at: '2026-11-09T12:00:00Z', published_by: 'System' }, ...(page.versions ?? [])].slice(0, 20);
    }
    for (const key of ['draft', 'published_snapshot'] as const) {
      const target = db.cms.settings[key], next = fresh.settings.published_snapshot;
      if (!target) continue;
      target.header = { ...target.header, header: next.header.header, header_cta: next.header.header_cta, top_bar: next.header.top_bar, ui: { ...next.header.ui, ...target.header.ui } };
      target.footer = { ...target.footer, footer_groups: next.footer.footer_groups, ...(next.footer.about_text ? { about_text: next.footer.about_text } : {}) };
    }
    for (const media of fresh.media) if (!db.cms.media.some(m => m.id === media.id)) db.cms.media.push(media);
    db['public_seed_version'] = 4; save(db);
  }
  // Home hero slider: add the five seed slides to the hero once, keeping any edited text.
  if (db['public_seed_version'] === 4) {
    const fresh = buildCmsSeed();
    const seedHero = fresh.pages.find(p => p.id === 'home')?.published_snapshot?.sections.find(s => s.id === 'home-hero');
    const page = db.cms.pages.find(p => p.id === 'home');
    if (seedHero && page) for (const snap of [page.draft, page.published_snapshot]) {
      const hero = snap?.sections.find(s => s.id === 'home-hero');
      const hc = hero?.content as Record<string, unknown> | undefined;
      if (hc && !hc['slides']) hc['slides'] = structuredClone((seedHero.content as Record<string, unknown>)['slides']);
    }
    for (const media of fresh.media) if (!db.cms.media.some(m => m.id === media.id)) db.cms.media.push(media);
    db['public_seed_version'] = 5; save(db);
  }
  // Replace only seed photos; preserve uploaded images, written copy, drafts and history.
  if (db['public_seed_version'] === 5) {
    const fresh = buildCmsSeed();
    for (const page of db.cms.pages) for (const snap of [page.draft, page.published_snapshot]) {
      for (const hero of snap?.sections.filter(s => s.type === 'hero_photo') ?? []) {
        const seed = fresh.pages.find(p => p.id === page.id)?.published_snapshot?.sections.find(s => s.id === hero.id);
        if (!seed) continue;
        const current = hero.content as Record<string, unknown>;
        const next = seed.content as Record<string, unknown>;
        const photo = current['photo'] as ImageField | undefined;
        if (photo?.url?.startsWith('/demo/')) { current['photo'] = next['photo']; current['theme'] = 'dark'; }
        const slides = current['slides'] as {photo?: ImageField}[] | undefined;
        const seedSlides = next['slides'] as {photo?: ImageField}[] | undefined;
        slides?.forEach((slide, i) => { if (slide.photo?.url?.startsWith('/demo/') && seedSlides?.[i]?.photo) slide.photo = structuredClone(seedSlides[i]?.photo); });
      }
    }
    for (const media of fresh.media) if (!db.cms.media.some(m => m.id === media.id && m.url === media.url)) db.cms.media.push(media);
    db['public_seed_version'] = 6; save(db);
  }
  // Home page CEO photo removed (blank placeholder). Applied once to existing sites, in draft and published copies.
  if (db['public_seed_version'] === 6) {
    const home = db.cms.pages.find(p => p.id === 'home');
    for (const snap of [home?.draft, home?.published_snapshot]) {
      const ceo = snap?.sections.find(s => s.id === 'home-ceo');
      const c = ceo?.content as { photo?: ImageField } | undefined;
      if (c?.photo) c.photo = { ...c.photo, url: '', alt: 'CEO photo placeholder' };
    }
    db['public_seed_version'] = 7; save(db);
  }
  return db.cms;
}

export const cms = {
  async getPublishedSettings(): Promise<PublishedSettings> {
    await delay();
    return stripInternal(structuredClone(cmsStore().settings.published_snapshot));
  },
  async getPublishedPage({ slug }: { slug: string }): Promise<PublishedPage> {
    await delay();
    const normalized = slug === 'home' ? '/' : slug.startsWith('/') ? slug : `/${slug}`;
    const page = cmsStore().pages.find(p => p.slug === normalized)?.published_snapshot;
    if (!page) throw new ApiError('page_not_found', 'This page is not published.');
    return stripInternal(structuredClone(page));
  },
};