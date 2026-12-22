import { useState } from 'react';
import { useSuspenseQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { BrandLogos, industriesOptions } from './CollectionSections';
import { ArrowUpRight, MapPin } from 'lucide-react';
import type { PublicSection } from '@/api/public-types';
import { useCategories } from '@/hooks/useCatalog';
import { usePublishedSettings } from '@/hooks/usePublishedPage';
import { Button } from '@/components/ui/button';
import { Image } from './Image';
import { SafeRichText } from './SafeRichText';
import { SiteLink } from './SiteLink';
export function CategoryGrid({ section }: { section: PublicSection }) {
  const { data } = useCategories(); const { data: { header: { ui } } } = usePublishedSettings();
  return <section className="site-section" id={section.id}><div className="site-container"><div className="site-grid site-category-grid">{data.map(c => <article className="site-card" key={c.id}><SiteLink className="site-card-image" href={`/products/${c.slug}`}><Image image={c.image} width={600} height={400} /></SiteLink><div className="site-card-content"><h2><SiteLink href={`/products/${c.slug}`}>{c.title}</SiteLink></h2><p>{c.intro}</p><SiteLink className="site-text-link" href={`/products/${c.slug}`}>{ui.view_all}<ArrowUpRight size={16} /></SiteLink></div></article>)}</div></div></section>;
}
export function IndustryCards({ section }: { section: PublicSection }) {const {data:items}=useSuspenseQuery(industriesOptions); return <section className="site-section" id={section.id}><div className="site-container site-grid">{items.map(i => <article className="site-card" key={i.title}><div className="site-card-image"><Image image={i.image} width={600} height={400} /></div><div className="site-card-content"><h2>{i.title}</h2><p>{i.text}</p></div></article>)}</div></section>; }
export function BrandGroups({ section }: { section: PublicSection }) { return <section className="site-section" id={section.id}><div className="site-container"><BrandLogos section={section} groups/></div></section>; }
export function ProjectGrid({ section }: { section: PublicSection }) {
  const [filter,setFilter] = useState(section.content.filter_chips?.[0] ?? 'All');
  const { data: { header: { ui } } } = usePublishedSettings();
  const {data:projects}=useSuspenseQuery({queryKey:['public-collections','projects'],queryFn:()=>api.publicCollections.projects()});
  const selected=(section.content as unknown as {projects?:{id?:string;slug?:string}[]}).projects;
  const source=selected?.length?selected.flatMap(s=>projects.filter(p=>p.id===s.id || p.slug===s.slug)):projects;
  const items = source.filter(i => filter === (section.content.filter_chips?.[0] ?? 'All') || i.category === filter);
  return <section className="site-section" id={section.id}><div className="site-container"><div className="site-filter-chips" aria-label="Project categories">{section.content.filter_chips?.map(f => <Button key={f} variant={f === filter ? 'default' : 'outline'} aria-pressed={f === filter} onClick={() => setFilter(f)}>{f}</Button>)}</div><div className="site-grid">{items.map(i => <article className="site-card" key={i.title}><SiteLink className="site-card-image" href={`/projects/${i.slug}`}><Image image={i.image} width={600} height={400} /></SiteLink><div className="site-card-content"><span className="site-eyebrow">{i.category}</span><h2><SiteLink href={`/projects/${i.slug}`}>{i.title}</SiteLink></h2><p className="site-project-location"><MapPin size={14} />{i.location}</p><SiteLink className="site-text-link" href={`/projects/${i.slug}`}>{ui.learn_more}<span className="sr-only"> about {i.title}</span><ArrowUpRight size={16} /></SiteLink></div></article>)}</div>{!items.length && <p role="status">{ui.no_projects}</p>}</div></section>;
}
export function RichText({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section"><div className="site-container site-reading"><h2>{section.content.headline}</h2>{[section.content.body,section.content.text,...section.content.paragraphs ?? []].filter(Boolean).map((p,i) => <SafeRichText value={p ?? undefined} key={i} />)}</div></section>; }
export function Faq({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section"><div className="site-container site-reading"><h2>{section.content.headline}</h2>{section.content.questions?.map(q => <details className="site-faq" key={q.question}><summary>{q.question}</summary><SafeRichText value={q.answer}/></details>)}</div></section>; }
export function Gallery({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section"><div className="site-container"><h2>{section.content.headline}</h2><div className="site-grid">{(section.content.gallery ?? section.images)?.map((i,index) => <a href={i.url} target="_blank" rel="noreferrer" key={index}><Image image={i} width={800} height={600} /></a>)}</div></div></section>; }
