import { ArrowUpRight, Check, GraduationCap, Store, Headset, BookOpen, Pill, Utensils, Shirt, Hotel, Hospital, Factory, Droplets, MapPin, type LucideIcon } from 'lucide-react';
import type { ContentItem, PublicSection, SectionContent, SiteLink as LinkData } from '@/api/public-types';
import { usePublishedSettings } from '@/hooks/usePublishedPage';
import { Button } from '@/components/ui/button';
import { Image } from './Image';
import { SafeRichText } from './SafeRichText';
import { SiteLink } from './SiteLink';
import { CategoryGrid, IndustryCards, BrandGroups, ProjectGrid, RichText, Faq, Gallery } from './AdditionalSections';
import { ContactSplit, QuoteForm } from './InquiryForm';
import { useSuspenseQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { BrandLogos } from './CollectionSections';
import { websiteRenderers } from './WebsiteSections';

const icons: Record<string, LucideIcon> = { 'graduation-cap': GraduationCap, store: Store, headset: Headset, 'book-open': BookOpen, pill: Pill, utensils: Utensils, shirt: Shirt, hotel: Hotel, hospital: Hospital, factory: Factory };
function Icon({ name }: { name?: string | undefined }) { const Symbol = icons[name ?? ''] ?? Droplets; return <Symbol size={26} aria-hidden="true" />; }
function Cta({ link, secondary = false }: { link?: LinkData | undefined; secondary?: boolean }) {
  if (!link) return null;
  return <Button asChild variant={secondary ? 'outline' : 'default'} className={secondary ? 'site-cta-secondary' : 'site-cta'}><SiteLink href={link.href}>{link.label}<ArrowUpRight size={17} /></SiteLink></Button>;
}
function Heading({ content, centered = false }: { content: SectionContent; centered?: boolean }) {
  return <div className={`site-section-heading ${centered ? 'centered' : ''}`}>{content.eyebrow && <span className="site-eyebrow">{content.eyebrow}</span>}{content.headline && <h2>{content.headline}</h2>}{content.intro && <p>{content.intro}</p>}</div>;
}
function Hero({ section }: { section: PublicSection }) {
  const c = section.content;
  return <section className="site-hero" id={section.id}>
    <Image image={section.images?.find(i => i.slot === 'hero_main')} eager className="site-hero-background" width={1536} height={1024} />
    <div className="site-container site-hero-inner"><div className="site-hero-copy"><span className="site-eyebrow">{c.eyebrow}</span><div className="site-hero-brand">{usePublishedSettings().data.site.name}</div><h1>{c.headline}</h1><p>{c.subheadline}</p><div className="site-actions"><Cta link={c.primary_cta} /><Cta link={c.secondary_cta} secondary /></div><div className="site-trust">{c.trust_chips?.map(chip => <span key={chip}><Check size={14} />{chip}</span>)}</div></div>
    <div className="site-hero-diamonds">{section.images?.filter(i => i.slot?.startsWith('hero_diamond')).map(image => <div key={image.slot} className="site-diamond"><Image image={image} width={512} height={512} eager /></div>)}</div></div>
  </section>;
}
function Stats({ section }: { section: PublicSection }) { return <section id={section.id} className="site-stats"><div className="site-container">{section.content.items?.map(item => <div key={item.label}><strong>{item.value}</strong><span>{item.label}</span></div>)}</div></section>; }
function AboutSplit({ section }: { section: PublicSection }) {
  const c = section.content;
  return <section id={section.id} className="site-section"><div className="site-container site-about"><div className="site-about-photo"><Image image={section.images?.[0] ?? c.image} width={800} height={640} /></div><div><Heading content={c} /><SafeRichText value={c.body} /><ul className="site-checks">{c.bullets?.map(b => <li key={b}><Check size={17} />{b}</li>)}</ul><Cta link={c.cta} /></div></div></section>;
}
function CardGrid({ section }: { section: PublicSection }) {
  const { data: { header } } = usePublishedSettings();
  return <section id={section.id} className="site-section site-tinted"><div className="site-container"><Heading content={section.content} centered /><div className="site-grid site-cards">{section.content.cards?.map((card,i) => <article className="site-card" key={card.title}><SiteLink href={card.href ?? '/products'} className="site-card-image"><Image image={card.image} width={600} height={400} /><span>{String(i + 1).padStart(2,'0')}</span></SiteLink><div className="site-card-content"><h3><SiteLink href={card.href ?? '/products'}>{card.title}</SiteLink></h3><p>{card.blurb}</p><SiteLink className="site-text-link" href={card.href ?? '/products'}>{header.ui.learn_more}<span className="sr-only"> about {card.title}</span><ArrowUpRight size={16} /></SiteLink></div></article>)}</div></div></section>;
}
function Pillars({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section"><div className="site-container"><Heading content={section.content} centered /><div className="site-pillars">{section.content.items?.map(item => <article key={item.title}><div className="site-icon-tile"><Icon name={item.icon} /></div><h3>{item.title}</h3><ul>{item.points?.map(point => <li key={point}>{point}</li>)}</ul></article>)}</div></div></section>; }
function ProductTiles({ section }: { section: PublicSection }) {
  const { data: { header } } = usePublishedSettings();
  return <section id={section.id} className="site-section site-tinted"><div className="site-container"><Heading content={section.content} /><div className="site-grid">{section.content.tiles?.map(tile => <article className="site-card" key={tile.title}><SiteLink href={tile.href ?? '/products'} className="site-card-image"><Image image={tile.image} width={600} height={400} /></SiteLink><div className="site-card-content"><h3>{tile.title}</h3><ul className="site-product-list">{tile.bullets?.map(b => <li key={b}>{b}</li>)}</ul><p className="site-brand-note">{tile.brands}</p><SiteLink className="site-text-link" href={tile.href ?? '/products'}>{header.ui.view_all}<ArrowUpRight size={16} /></SiteLink></div></article>)}</div></div></section>;
}
function IconGrid({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section"><div className="site-container"><Heading content={section.content} centered /><div className="site-grid site-industries">{section.content.items?.map(item => <article key={item.title}><Icon name={item.icon} /><h3>{item.title}</h3>{item.text && <p>{item.text}</p>}</article>)}</div><div className="site-center"><Cta link={section.content.cta} secondary /></div></div></section>; }
function Process({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section site-tinted"><div className="site-container"><Heading content={section.content} centered /><ol className="site-process">{section.content.steps?.map((step,i) => <li key={step.title}><span>{String(i+1).padStart(2,'0')}</span><div><h3>{step.title}</h3><p>{step.text}</p></div></li>)}</ol></div></section>; }
function BrandMarquee({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section"><div className="site-container"><Heading content={section.content} centered /><BrandLogos section={section}/><div className="site-center"><Cta link={section.content.cta} secondary /></div></div></section>; }
function ProjectCards({ section }: { section: PublicSection }) {const {data:projects}=useSuspenseQuery({queryKey:['public-collections','projects'],queryFn:()=>api.publicCollections.projects()});const {data:featured}=useSuspenseQuery({queryKey:['public-collections','featured-projects'],queryFn:()=>api.publicCollections.projects({featured:true})});const selected=(section.content as unknown as {projects?:{id?:string;slug?:string}[]}).projects;const items=selected?.length?selected.flatMap(s=>projects.filter(p=>s.id===p.id || s.slug===p.slug)):featured; return <section id={section.id} className="site-section site-tinted"><div className="site-container"><div className="site-heading-row"><Heading content={section.content} /><Cta link={section.content.cta} secondary /></div><div className="site-grid">{items.slice(0,3).map((project: ContentItem) => <article className="site-card" key={project.title}><SiteLink href={`/projects/${project.slug}`} className="site-card-image"><Image image={project.image} width={600} height={400} /></SiteLink><div className="site-card-content"><span className="site-eyebrow">{project.category}</span><h3><SiteLink href={`/projects/${project.slug}`}>{project.title}</SiteLink></h3><p className="site-project-location"><MapPin size={14} />{project.location}</p></div></article>)}</div></div></section>; }
function CtaBand({ section }: { section: PublicSection }) { const c=section.content; return <section id={section.id} className="site-cta-band"><div className="site-container"><div><h2>{c.headline}</h2><p>{c.text}</p></div><div className="site-actions"><Cta link={c.button} /><Cta link={c.secondary} secondary /></div></div></section>; }
function PageHero({ section }: { section: PublicSection }) { return <section id={section.id} className={`site-page-hero ${section.images?.[0]?.url ? 'site-photo-hero' : ''}`}>{section.images?.[0]?.url && <Image image={section.images[0]} className="site-page-hero-photo" width={1536} height={660} eager />}<div className="site-container"><span className="site-eyebrow">{section.content.eyebrow}</span><h1>{section.content.headline}</h1>{section.content.text && <p>{section.content.text}</p>}</div></section>; }
function RichTextSplit({ section }: { section: PublicSection }) { return <section id={section.id} className="site-section"><div className="site-container site-about"><div><Heading content={section.content} />{section.content.paragraphs?.map(p => <p className="site-body" key={p}>{p}</p>)}</div><Image image={section.images?.[0] ?? section.content.image} /></div></section>; }
function HighlightBand({ section }: { section: PublicSection }) { return <section id={section.id} className="site-highlight"><div className="site-container">{section.content.text}</div></section>; }
function Offices({ section }: { section: PublicSection }) { const {data:{site}}=usePublishedSettings();return <section id={section.id} className="site-section"><div className="site-container"><Heading content={section.content} /><div className="site-offices">{site.offices.map(office => <div key={office.id}><MapPin /><h3>{office.label}</h3><p>{office.address}</p><a href={`tel:${site.phone.replace(/\s/g,'')}`}>{site.phone}</a><a href={`mailto:${site.email}`}>{site.email}</a></div>)}</div></div></section>; }

const renderers: Record<string, (props: { section: PublicSection }) => React.ReactNode> = {
  hero: Hero, stats: Stats, about_split: AboutSplit, card_grid: CardGrid, pillars: Pillars,
  product_tiles: ProductTiles, icon_grid: IconGrid, process: Process, brand_marquee: BrandMarquee,
  project_cards: ProjectCards, cta_band: CtaBand, page_hero: PageHero, rich_text_split: RichTextSplit,
  highlight_band: HighlightBand, offices: Offices,
  category_grid: CategoryGrid, industry_cards: IndustryCards, brand_groups: BrandGroups,
  project_grid: ProjectGrid, contact_split: ContactSplit, quote_form: QuoteForm,
  rich_text: RichText, faq: Faq, gallery: Gallery,
  ...websiteRenderers,
};
export function SectionRenderer({ sections }: { sections: PublicSection[] }) {
  const visible = sections.filter(s => s.visible !== false);
  const out: React.ReactNode[] = [];
  for (let i = 0; i < visible.length; i++) {
    const a = visible[i]!, b = visible[i + 1];
    // A contact form followed by office cards renders side by side, as in the approved Contact design.
    if (a.type === 'contact_form' && b?.type === 'office_cards') { out.push(<div className="uhw-contact-pair" key={a.id}>{render(a)}{render(b)}</div>); i++; continue; }
    out.push(render(a));
  }
  return <>{out}</>;
}
function render(section: PublicSection) {
  return [section].map(section => { const Component = renderers[section.type]; const style = section.style; return Component ? style ? <div key={section.id} className={`cms-section-style ${style.background ? `cms-style-bg-${style.background}` : ''} ${style.spacing ? `cms-spacing-${style.spacing}` : ''} ${style.alignment ? `cms-align-${style.alignment}` : ''} ${style.width ? `cms-width-${style.width}` : ''}`}><Component section={section} /></div> : <Component section={section} key={section.id} /> : null; })[0];
}