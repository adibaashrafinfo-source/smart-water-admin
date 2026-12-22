import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight, Check, ClipboardList } from 'lucide-react';
import { industryOptions } from '@/hooks/useIndustries';
import { industriesOptions } from './CollectionSections';
import { Image } from './Image';
import { SiteLink } from './SiteLink';
import { SafeRichText } from './SafeRichText';
import { Button } from '@/components/ui/button';

export function IndustryPage({slug}: {slug: string}) {
 const {data: industry} = useSuspenseQuery(industryOptions(slug));
 const {data: industries} = useSuspenseQuery(industriesOptions);
 return <>
  <section className="uhw-industry-hero"><Image image={industry.image} eager width={1600} height={900}/><div className="uhw-container"><nav className="uhw-crumb" aria-label="Breadcrumb"><SiteLink href="/">Home</SiteLink><span>/</span><SiteLink href="/industries">Industries</SiteLink><span>/</span><span>{industry.title}</span></nav><span className="uh-eyebrow">Industry Solutions</span><h1>{industry.title}</h1><p>{industry.text}</p><Button asChild className="uh-btn uh-btn-red"><SiteLink href="/request-quote">Discuss your requirements<ArrowRight size={16}/></SiteLink></Button></div></section>
  <section className="uhw-section"><div className="uhw-container uhw-industry-overview"><div><span className="uh-eyebrow">Understanding your industry</span><h2>Water quality for every process</h2><SafeRichText value={industry.body}/></div>{industry.requirements.length > 0 && <aside><ClipboardList size={30}/><h3>Project requirements</h3><ul>{industry.requirements.map(r => <li key={r}><Check size={17}/>{r}</li>)}</ul></aside>}</div></section>
  {industry.solutions.length > 0 && <section className="uhw-section sky"><div className="uhw-container"><div className="uhw-head"><span className="uh-eyebrow">Treatment approach</span><h2>A complete solution, from source to use</h2></div><div className="uhw-grid cols-3">{industry.solutions.map((s,i) => <article className="uh-card uhw-solution" key={s.title}><span>{String(i+1).padStart(2,'0')}</span><h3>{s.title}</h3><p>{s.text}</p></article>)}</div></div></section>}
  {industry.project_title && <section className="uhw-section"><div className="uhw-container"><span className="uh-eyebrow">Project details</span><div className="uhw-project-showcase"><Image image={industry.project_image ?? industry.image} width={900} height={700}/><div>{industry.is_sample && <span className="uhw-sample">Demonstration project · Not a client case study</span>}<h2>{industry.project_title}</h2><p>{industry.project_text}</p><dl className="site-spec-table">{industry.project_facts.map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl><Button asChild className="uh-btn uh-btn-red"><SiteLink href="/request-quote">Plan a similar solution<ArrowRight size={16}/></SiteLink></Button></div></div></div></section>}
  {industry.gallery.length > 0 && <section className="uhw-section sky"><div className="uhw-container"><span className="uh-eyebrow">Inside the application</span><h2>Industry gallery</h2><div className="uhw-industry-gallery">{industry.gallery.map((image,i) => <Image key={image.url ?? i} image={image} width={900} height={600}/>)}</div></div></section>}
  <section className="uhw-section"><div className="uhw-container"><span className="uh-eyebrow">Explore more</span><h2>Other industries we serve</h2><div className="uhw-grid cols-3 uhw-related-grid">{industries.filter(i => i.id !== industry.id).slice(0,3).map(i => <article className="uh-card uhw-related-card" key={i.id}><SiteLink href={`/industries/${i.slug}`}><Image image={i.image} width={600} height={400}/><div><h3>{i.title}</h3><span>Explore industry<ArrowRight size={16}/></span></div></SiteLink></article>)}</div></div></section>
 </>;
}