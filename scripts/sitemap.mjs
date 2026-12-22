import { readFile, writeFile } from 'node:fs/promises';
const site = JSON.parse(await readFile(new URL('../src/content/default-site.json', import.meta.url), 'utf8'));
const urls = site.pages.filter(p => !p.template).map(p => p.slug);
for (const category of site.pages.find(p => p.seed_categories)?.seed_categories ?? []) {
  if (category.visible === false) continue;
  urls.push(`/products/${category.slug}`);
  for (const item of category.items.filter(i => i.visible !== false)) urls.push(`/products/${category.slug}/${item.slug}`);
}
for (const section of site.pages.find(p => p.id === 'projects')?.sections ?? []) for (const item of section.content.items ?? []) if (item.slug && item.visible !== false) urls.push(`/projects/${item.slug}`);
for (const section of site.pages.find(p => p.id === 'industries')?.sections ?? []) for (const item of section.content.cards ?? []) if (item.slug && item.visible !== false) urls.push(`/industries/${item.slug}`);
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
await writeFile(new URL('../public/sitemap.xml', import.meta.url), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...new Set(urls)].map(p => `  <url><loc>${escape(`https://${site.site.domain}${p}`)}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`Generated sitemap with ${new Set(urls).size} URLs.`);
