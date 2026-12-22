import { cmsStore } from './cms';
import { collectionRows } from './collection-store';
import { xmlEscape } from '@/lib/rules/collections';
import { runtime } from './runtime';
const DEFAULT_ORIGIN = 'https://uhtechnology.lovable.app';
export function sitemapPaths(): string[] {
 const pages=cmsStore().pages.filter(p=>p.published_snapshot && !p.slug.includes(':') && !p.published_snapshot.seo.noindex).map(p=>p.slug);
 const categories=collectionRows('cms_catalog_categories').filter(c=>c['visible']===true && !(c['seo'] as {noindex?:boolean})?.noindex);
 const allVisibleCategories=collectionRows('cms_catalog_categories').filter(c=>c['visible']===true);
 const items=collectionRows('cms_catalog_items').filter(i=>i['visible']===true && !(i['seo'] as {noindex?:boolean})?.noindex && allVisibleCategories.some(c=>c['id']===i['category_id']));
 const projects=collectionRows('cms_projects').filter(p=>p['visible']===true && !(p['seo'] as {noindex?:boolean})?.noindex);
 const industries=collectionRows('cms_industries').filter(p=>p['visible']===true && !(p['seo'] as {noindex?:boolean})?.noindex);
 return [...new Set([...pages,...categories.map(c=>`/products/${c['slug']}`),...items.map(i=>`/products/${allVisibleCategories.find(c=>c['id']===i['category_id'])?.['slug']}/${i['slug']}`),...projects.map(p=>`/projects/${p['slug']}`),...industries.map(p=>`/industries/${p['slug']}`)])];
}
export const sitemap={
 async xml(){const origin=runtime.origin||DEFAULT_ORIGIN;return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapPaths().map(p=>`  <url><loc>${xmlEscape(origin+p)}</loc></url>`).join('\n')}\n</urlset>`;},
 async sync(){
  if(typeof window==='undefined' || !('serviceWorker' in navigator))return;
  try {
   await navigator.serviceWorker.register('/uh-sitemap-worker.js',{scope:'/'});
   const registration=await navigator.serviceWorker.ready;
   const worker=registration.active;if(!worker)return;
   const xml=await sitemap.xml();
   await new Promise<void>(resolve=>{const channel=new MessageChannel();const timer=setTimeout(resolve,1500);channel.port1.onmessage=()=>{clearTimeout(timer);channel.port1.close();resolve();};worker.postMessage({type:'UH_SITEMAP',xml},[channel.port2]);});
  }catch { /* Browser may block workers; XML download remains available. */ }
 },
};