import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowUpRight, ArrowRight, Check, Phone } from 'lucide-react';
import { useState } from 'react';
import type { CatalogCategory, CatalogItem, PublicProject } from '@/api/catalog-types';
import { itemsOptions, itemOptions, projectOptions } from '@/hooks/useCatalog';
import { usePublishedSettings } from '@/hooks/usePublishedPage';
import { Button } from '@/components/ui/button';
import { Image } from './Image';
import { SiteLink } from './SiteLink';
import { SectionRenderer } from './SectionRenderer';
import { Link } from '@tanstack/react-router';
import { JsonLd, breadcrumbData } from './StructuredData';
import { SafeRichText } from './SafeRichText';
import { api } from '@/api';

function QuoteButton({ item }: { item: CatalogItem }) { const { data: { header: { ui } } } = usePublishedSettings(); return <Button asChild className="site-cta"><Link to="/request-quote" search={{ item: item.title, product_id: item.id }}>{ui.request_quote}<ArrowUpRight size={17} /></Link></Button>; }
function Breadcrumbs({ category, title, path }: { category?: CatalogCategory | CatalogItem; title: string; path: string }) {
 const { data: { site, header: { ui } } } = usePublishedSettings();
 const categoryName = category && ('category_title' in category ? category.category_title : category.title);
 const categorySlug = category && ('category_slug' in category ? category.category_slug : category.slug);
 const links = [{ label: ui.home, href: '/' }, { label: category ? ui.products : ui.projects, href: category ? '/products' : '/projects' }, ...(category && 'category_title' in category ? [{ label: categoryName ?? '', href: `/products/${categorySlug}` }] : []), { label: title, href: path }];
 return <><nav className="site-breadcrumbs" aria-label="Breadcrumb">{links.map((l,i) => <span key={l.href}>{i > 0 && <span aria-hidden="true">/</span>}{i === links.length-1 ? l.label : <SiteLink href={l.href}>{l.label}</SiteLink>}</span>)}</nav><JsonLd data={breadcrumbData(site.domain, links)} /></>;
}
export function CategoryPage({ category }: { category: CatalogCategory }) {
 const { data: items } = useSuspenseQuery(itemsOptions(category.slug)); const { data: { header: { ui } } } = usePublishedSettings();
 return <><section className="site-page-hero"><div className="site-container"><Breadcrumbs category={category} title={category.title} path={`/products/${category.slug}`} /><h1>{category.title}</h1><p>{category.intro}</p></div></section><section className="site-section"><div className="site-container site-grid">{items.map(i => <article className="site-card" key={i.id}><SiteLink className="site-card-image" href={`/products/${category.slug}/${i.slug}`}><Image image={i.image} width={600} height={400} /></SiteLink><div className="site-card-content"><h2><SiteLink href={`/products/${category.slug}/${i.slug}`}>{i.title}</SiteLink></h2>{i.summary && <p>{i.summary}</p>}{i.specs?.length ? <ul className="site-spec-chips">{i.specs.slice(0,2).map(s => <li key={s.label}>{s.label}: {s.value}</li>)}</ul> : null}<div className="site-catalog-actions"><SiteLink className="site-text-link" href={`/products/${category.slug}/${i.slug}`}>{ui.learn_more}<span className="sr-only"> about {i.title}</span><ArrowUpRight size={15} /></SiteLink><QuoteButton item={i} /></div></div></article>)}</div></section></>;
}
export function ItemPage({ category, slug }: { category: string; slug: string }) {
 const { data: item } = useSuspenseQuery(itemOptions(category,slug));
 const { data: products } = useSuspenseQuery({queryKey:['catalog','suggested',category],queryFn:()=>api.catalog.items()});
 const { data: { site, header: { ui } } } = usePublishedSettings();
 const [selected, setSelected] = useState(0);
 const photos = [item.image, ...(item.gallery ?? [])].filter((image): image is NonNullable<typeof image> => Boolean(image?.url));
 const related = products.filter(p => p.id !== item.id).sort((a,b) => Number(b.category_slug === category) - Number(a.category_slug === category)).slice(0,4);
 return <>
 <section className="uhw-product-intro"><div className="uhw-container"><Breadcrumbs category={item} title={item.title} path={`/products/${category}/${slug}`} /><div className="uhw-product-layout"><div className="uhw-product-visual"><div className="uhw-product-main"><Image image={photos[selected] ?? item.image} width={900} height={750} eager /></div>{photos.length > 1 && <div className="uhw-product-thumbs">{photos.map((photo,i) => <Button key={photo.url ?? i} variant="outline" className={selected===i?'selected':''} aria-label={`View product image ${i+1}`} aria-pressed={selected===i} onClick={()=>setSelected(i)}><Image image={photo} width={160} height={120}/></Button>)}</div>}</div><div className="uhw-product-copy"><span className="uh-eyebrow">{item.category_title}</span><h1>{item.title}</h1><p>{item.summary}</p>{Boolean(item.specs?.length) && <dl className="uhw-product-highlights">{item.specs?.slice(0,3).map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>}<div className="uhw-actions"><QuoteButton item={item}/><Button asChild variant="outline"><a href={`tel:${site.phone.replace(/\s/g,'')}`}><Phone size={16}/>Talk to an expert</a></Button></div>{Boolean(item.brands?.length) && <p className="uhw-product-brands">{item.brands?.join(' · ')}</p>}</div></div></div></section>
 <nav className="uhw-product-nav" aria-label="Product sections"><div className="uhw-container"><a href="#product-overview">{ui.overview}</a>{Boolean(item.specs?.length) && <a href="#product-specifications">{ui.specifications}</a>}{Boolean(item.applications?.length) && <a href="#product-applications">{ui.applications}</a>}<a href="#suggested-products">Suggested products</a></div></nav>
 <section className="uhw-section"><div className="uhw-container uhw-product-details"><div><div id="product-overview" className="uhw-detail-anchor"><span className="uh-eyebrow">Product information</span><h2>{ui.overview}</h2><SafeRichText value={item.body || item.summary}/></div>{item.extra_blocks?.map(b=><div className="site-detail-block" key={b.title}><h3>{b.title}</h3><SafeRichText value={b.text}/></div>)}{Boolean(item.specs?.length) && <div id="product-specifications" className="uhw-detail-anchor"><h2>{ui.specifications}</h2><dl className="site-spec-table">{item.specs?.map(s=><div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl></div>}{[{title:ui.applications,rows:item.applications,id:'product-applications'},{title:ui.accessories,rows:item.accessories,id:'product-accessories'}].map(b=>b.rows?.length?<div id={b.id} className="uhw-detail-anchor" key={b.title}><h2>{b.title}</h2><ul className="uhw-product-checks">{b.rows.map(r=><li key={r}><Check size={17}/>{r}</li>)}</ul></div>:null)}</div><aside className="uhw-product-support"><span className="uh-eyebrow">Technical selection</span><h3>Find the right fit for your application</h3><p>Share your water quality, required capacity and operating conditions with our team.</p><QuoteButton item={item}/></aside></div></section>
 {Boolean(item.gallery?.length) && <SectionRenderer sections={[{id:'item-gallery',type:'gallery',content:{headline:ui.gallery,gallery:item.gallery}}]}/>}
 {related.length > 0 && <section id="suggested-products" className="uhw-section sky"><div className="uhw-container"><span className="uh-eyebrow">Complete your solution</span><h2>Suggested products</h2><div className="uhw-grid cols-4 uhw-related-grid">{related.map(p=><article className="uh-card uhw-related-card" key={p.id}><SiteLink href={`/products/${p.category_slug}/${p.slug}`}><Image image={p.image} width={600} height={400}/><div><small>{p.category_title}</small><h3>{p.title}</h3><span>View product<ArrowRight size={16}/></span></div></SiteLink></article>)}</div></div></section>}
 </>;
}
export function ProjectPage({ slug }: { slug: string }) {
 const { data: p } = useSuspenseQuery(projectOptions(slug)); const { data: { header: { ui } } } = usePublishedSettings();
 return <section className="site-section"><div className="site-container"><Breadcrumbs title={p.title} path={`/projects/${slug}`} /><div className="site-item-layout"><Image image={p.image} eager width={800} height={650} /><div><span className="site-eyebrow">{p.category}</span><h1>{p.title}</h1><p className="site-body">{p.location}</p><p className="site-body">{p.is_sample ? 'Sample project' : p.summary}</p><dl className="site-spec-table">{[{label:'Location',value:p.location},{label:'Capacity',value:p.capacity?.startsWith('[') ? undefined : p.capacity},{label:'Year',value:p.year},{label:'Client',value:p.client_name}].filter(s => s.value).map(s => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>{p.body && <p className="site-body">{p.body}</p>}<Button asChild><SiteLink href="/request-quote">{ui.request_quote}<ArrowUpRight size={16} /></SiteLink></Button></div></div>{Boolean(p.gallery?.length) && <SectionRenderer sections={[{ id:'project-gallery', type:'gallery', content:{ headline:ui.gallery, gallery:p.gallery } }]} />}</div></section>;
}
