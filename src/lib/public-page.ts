import type { PublishedPage } from '@/api/public-types';
import defaultSite from '@/content/default-site.json';

export function publicHead(page: PublishedPage | undefined, fallbackTitle: string, detail?: string, path?: string) {
  const title = detail ? `${detail} | Smart Water & Technologies` : page?.seo.title ?? `${fallbackTitle} | Smart Water & Technologies`;
  const description = page?.seo.description ?? 'Smart Water & Technologies water treatment solutions in Bangladesh.';
  const image = page?.seo.og_image;
  return { links: [{ rel: 'canonical', href: `https://${defaultSite.site.domain}${path ?? page?.page.slug ?? '/'}` }], meta: [
    { title }, { name: 'description', content: description },
    { property: 'og:title', content: title }, { property: 'og:description', content: description },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
    ...(page?.seo.noindex ? [{name:'robots',content:'noindex, follow'}] : []),
    ...(image?.startsWith('https://') ? [{ property: 'og:image', content: image }, { name: 'twitter:image', content: image }] : []),
  ] };
}