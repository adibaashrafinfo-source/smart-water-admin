import { useEffect, useMemo, useState, Fragment, type ReactNode } from 'react';
import {
  ArrowRight, ChevronRight, ChevronLeft, Search, Settings, Package, Globe, Headset, Leaf, Droplet, Cpu, Users, Award, ShieldCheck, Target, Eye, Gem,
  Factory, Utensils, Pill, Waves, Zap, Building2, Container, Sprout, Wrench, Truck, ClipboardList, Phone, Mail, Clock, MapPin, Trophy, Check,
  FlaskConical, Filter, Gauge, Layers, Boxes, Cog, Handshake, Lightbulb, Star, CircleDollarSign, Home, type LucideIcon,
} from 'lucide-react';
import type { ImageField, PublicSection } from '@/api/public-types';
import { usePublishedSettings } from '@/hooks/usePublishedPage';
import { Image } from './Image';
import { SiteLink } from './SiteLink';
import { InquiryForm } from './InquiryForm';
import { useSuspenseQuery } from '@tanstack/react-query';
import { industriesOptions } from './CollectionSections';

/* Loose content shapes: every value comes from CMS data and may be missing. */
type Btn = { label?: string; href?: string };
type Item = { icon?: string; title?: string; caption?: string; text?: string; href?: string; image?: ImageField; brands?: string; label?: string; value?: string; checklist?: string[]; lines?: string[]; social?: boolean; name?: string; category?: string; group?: string; color?: string; logo?: ImageField; address?: string; phone?: string; email?: string; hours?: string; photo?: ImageField; x?: number; y?: number };
type C = Record<string, unknown> & {
  eyebrow?: string; headline?: string; subtitle?: string; text?: string; intro?: string; line?: string; caption?: string; title?: string; message?: string; name?: string; role?: string; company?: string; quote?: string;
  body_1?: string; body_2?: string; body_3?: string; primary?: Btn; secondary?: Btn; button?: Btn; link_label?: string; theme?: string; mode?: string; style?: string; columns?: string; breadcrumb?: boolean; show_wave?: boolean; accent?: boolean; show_search?: boolean;
  search_placeholder?: string; badge_title?: string; badge_text?: string; all_label?: string; background?: string;
  photo?: ImageField; photo_1?: ImageField; photo_2?: ImageField; photo_3?: ImageField; wave?: ImageField; signature?: ImageField; image?: ImageField; map_image?: ImageField; background_image?: ImageField;
  items?: Item[]; cards?: Item[]; tiles?: Item[]; brands?: Item[]; categories?: Item[]; steps?: Item[]; offices?: Item[]; pins?: Item[]; photos?: ImageField[];
};
const content = (s: PublicSection) => s.content as unknown as C;

const icons: Record<string, LucideIcon> = {
  settings: Settings, package: Package, globe: Globe, headset: Headset, leaf: Leaf, droplet: Droplet, droplets: Droplet, cpu: Cpu, users: Users, award: Award,
  'shield-check': ShieldCheck, target: Target, eye: Eye, gem: Gem, factory: Factory, utensils: Utensils, pill: Pill, waves: Waves, zap: Zap, building: Building2,
  container: Container, sprout: Sprout, wrench: Wrench, truck: Truck, clipboard: ClipboardList, phone: Phone, mail: Mail, clock: Clock, 'map-pin': MapPin,
  trophy: Trophy, check: Check, flask: FlaskConical, 'flask-conical': FlaskConical, filter: Filter, gauge: Gauge, layers: Layers, boxes: Boxes, cog: Cog,
  handshake: Handshake, lightbulb: Lightbulb, star: Star, money: CircleDollarSign, home: Home, search: Search,
};
export function UhIcon({ name, size = 22 }: { name?: string | undefined; size?: number }) { const I = icons[name ?? ''] ?? Droplet; return <I size={size} aria-hidden="true" strokeWidth={1.8} />; }

/** Renders `[[word]]` markup as red highlighted text. React escapes everything, so no HTML is ever injected. */
export function Hl({ text }: { text?: string | undefined }) {
  if (!text) return null;
  return <>{text.split(/(\[\[[^\]]+\]\])/g).map((part, i) => part.startsWith('[[') && part.endsWith(']]') ? <span className="uh-hl" key={i}>{part.slice(2, -2)}</span> : <Fragment key={i}>{part}</Fragment>)}</>;
}
export const plainHeadline = (text?: string) => (text ?? '').replace(/\[\[|\]\]/g, '');

function Button({ link, outline = false, light = false }: { link?: Btn | undefined; outline?: boolean; light?: boolean }) {
  if (!link?.label) return null;
  return <SiteLink href={link.href ?? '/contact'} className={`uh-btn ${outline ? 'uh-btn-outline' : 'uh-btn-red'} ${light ? 'uh-btn-light' : ''}`}>{link.label}{!outline && <ArrowRight size={16} aria-hidden="true" />}</SiteLink>;
}
function Arrow({ href, label }: { href?: string | undefined; label?: string | undefined }) {
  return <SiteLink href={href ?? '/contact'} className="uh-arrow" aria-label={label ? `Open ${label}` : 'Open'}><ArrowRight size={15} aria-hidden="true" /></SiteLink>;
}
function Head({ c, side, center = false }: { c: C; side?: ReactNode; center?: boolean }) {
  return <div className={`uhw-head ${side ? 'split' : ''} ${center ? 'center' : ''}`}><div>{c.eyebrow && <span className="uh-eyebrow">{c.eyebrow}</span>}{c.headline && <h2><Hl text={c.headline} /></h2>}</div>{side ?? (c.intro && <p className="uhw-intro">{c.intro}</p>)}</div>;
}
function Shell({ section, className = '', children }: { section: PublicSection; className?: string; children: ReactNode }) {
  return <section id={section.id} className={`uhw-section ${className}`}><div className="uhw-container">{children}</div></section>;
}

/* ---------- hero ---------- */
type Slide = { photo?: ImageField | undefined; headline?: string | undefined; subtitle?: string | undefined; text?: string | undefined };
export function HeroPhoto({ section }: { section: PublicSection }) {
  const c = content(section); const dark = c.theme === 'dark';
  const { data: { header } } = usePublishedSettings();
  const slides: Slide[] = (c['slides'] as Slide[] | undefined)?.filter(sl => sl.photo?.url || sl.headline) ?? [];
  const list: Slide[] = slides.length ? slides : [{ photo: c.photo, headline: c.headline, subtitle: c.subtitle, text: c.text }];
  const [idx, setIdx] = useState(0); const [paused, setPaused] = useState(false);
  const count = list.length;
  useEffect(() => {
    if (count < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setTimeout(() => setIdx(i => (i + 1) % count), 6500);
    return () => window.clearTimeout(t);
  }, [idx, count, paused]);
  const cur = list[idx] ?? list[0];
  if (!cur) return null;
  const go = (n: number) => setIdx((n + count) % count);
  return <section id={section.id} className={`uhw-hero ${dark ? 'dark' : ''} ${c.breadcrumb ? 'inner' : 'home'} ${count > 1 ? 'slider' : ''}`} aria-roledescription={count > 1 ? 'carousel' : undefined} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
    <div className="uhw-hero-photo">{list.map((sl, i) => <div key={i} className={`uhw-slide-img ${i === idx ? 'on' : ''}`} aria-hidden={i !== idx}><Image className="uhw-slide-bg" image={sl.photo ?? c.photo} eager={i === 0} width={1600} height={900} /><Image className="uhw-slide-main" image={sl.photo ?? c.photo} eager={i === 0} width={1600} height={900} /></div>)}</div>
    <div className="uhw-container uhw-hero-inner"><div className="uhw-hero-copy" key={idx} aria-live={count > 1 ? 'polite' : undefined}>
      {c.breadcrumb && <nav aria-label="Breadcrumb" className="uhw-crumb"><SiteLink href="/">{header.ui.home}</SiteLink><ChevronRight size={13} aria-hidden="true" /><span>{plainHeadline(c.headline)}</span></nav>}
      <h1><Hl text={cur.headline} /></h1>
      {cur.subtitle && <p className="uhw-hero-sub">{cur.subtitle}</p>}
      {cur.text && <p className="uhw-hero-text">{cur.text}</p>}
      {(c.primary?.label || c.secondary?.label) && <div className="uhw-actions"><Button link={c.primary} /><Button link={c.secondary} outline /></div>}
    </div>
    {count > 1 && <div className="uhw-slider-nav">
      <button type="button" className="uhw-round" aria-label="Previous slide" onClick={() => go(idx - 1)}><ChevronLeft size={18} /></button>
      <div className="uhw-dots">{list.map((_, i) => <button key={i} type="button" aria-label={`Slide ${i + 1} of ${count}`} aria-current={i === idx} className={i === idx ? 'on' : ''} onClick={() => go(i)}><span style={{ animationPlayState: paused ? 'paused' : 'running' }} /></button>)}</div>
      <button type="button" className="uhw-round" aria-label="Next slide" onClick={() => go(idx + 1)}><ChevronRight size={18} /></button>
    </div>}</div>
    {c.items && c.items.length > 0 && <div className="uhw-trust"><div>{c.items.slice(0, 3).map(i => <span key={i.text}><UhIcon name={i.icon} size={24} />{i.text}</span>)}</div></div>}
    {c.show_wave !== false && <div className="uhw-wave" aria-hidden="true">{c.wave?.url && <img src={c.wave.url} alt="" loading="eager" width={1600} height={608} />}</div>}
  </section>;
}

/* ---------- feature strip (static or tab anchors) ---------- */
export function FeatureStrip({ section }: { section: PublicSection }) {
  const c = content(section); const items = c.items ?? []; const tabs = c.mode === 'tabs';
  const [active, setActive] = useState(0);
  return <section id={section.id} className={`uhw-strip-wrap ${!tabs && items.length === 5 ? 'uhw-benefits-strip' : ''}`}><div className="uhw-container"><div className={`uhw-strip cols-${items.length} ${tabs ? 'tabs' : ''}`} role={tabs ? 'tablist' : undefined}>
    {items.map((i, n) => {
      const inner = <><span className={`uhw-strip-icon ${(c.style === 'red-first' && n === 0) || (tabs && n === active) ? 'red' : ''}`}><UhIcon name={i.icon} size={24} /></span><strong>{i.title}</strong>{i.caption && <small>{i.caption}</small>}</>;
      return tabs ? <a key={i.title} href={i.href ?? '#'} role="tab" aria-selected={n === active} className={n === active ? 'active' : ''} onClick={() => setActive(n)}>{inner}</a> : <div key={i.title}>{inner}</div>;
    })}
  </div></div></section>;
}

/* ---------- about with diamond collage ---------- */
export function AboutDiamond({ section }: { section: PublicSection }) {
  const c = content(section);
  return <Shell section={section} className="uhw-about-diamond"><div className="uhw-two">
    <div><span className="uh-eyebrow">{c.eyebrow}</span><h2><Hl text={c.headline} /></h2>{[c.body_1, c.body_2].filter(Boolean).map(p => <p className="uhw-body" key={p}>{p}</p>)}<div className="uhw-actions"><Button link={c.button} /></div></div>
    <div className="uhw-diamonds">{c.wave?.url && <img className="uhw-diamond-wave" src={c.wave.url} alt="" loading="lazy" width={1600} height={608} />}
      {[c.photo_1, c.photo_2, c.photo_3].map((p, i) => <div key={i} className={`uhw-diamond d${i + 1}`}><Image image={p} width={520} height={520} /></div>)}
      {c.accent !== false && <span className="uhw-diamond-accent" aria-hidden="true" />}</div>
  </div></Shell>;
}

/* ---------- about company (About page) ---------- */
export function AboutCompany({ section }: { section: PublicSection }) {
  const c = content(section);
  return <Shell section={section} className="uhw-about-company"><div className="uhw-two">
    <div className="uhw-company-photos"><span className="uhw-red-square" aria-hidden="true" /><div className="main"><Image image={c.photo_1} width={800} height={460} /></div><div className="row"><Image image={c.photo_2} width={400} height={260} /><Image image={c.photo_3} width={400} height={260} /></div></div>
    <div><span className="uh-eyebrow">{c.eyebrow}</span><h2><Hl text={c.headline} /></h2>{[c.body_1, c.body_2, c.body_3].filter(Boolean).map(p => <p className="uhw-body" key={p}>{p}</p>)}<div className="uhw-actions"><Button link={c.button} /></div></div>
  </div></Shell>;
}

/* ---------- CEO message ---------- */
export function CeoMessage({ section }: { section: PublicSection }) {
  const c = content(section);
  return <section id={section.id} className="uhw-section uhw-ceo"><div className="uhw-container uhw-ceo-grid">
    <div className="uhw-ceo-photo">{c.photo?.url ? <Image image={c.photo} width={600} height={520} /> : <div className="uhw-ceo-blank" role="img" aria-label="Photo placeholder" />}</div>
    <div><span className="uh-eyebrow">{c.eyebrow}</span><h2><Hl text={c.title} /></h2><p className="uhw-body">{c.message}</p>
      {c.signature?.url ? <img className="uhw-signature" src={c.signature.url} alt={c.signature.alt} width={160} height={50} loading="lazy" /> : <svg className="uhw-signature" viewBox="0 0 160 50" aria-hidden="true"><path d="M8 38c10-22 22-30 26-22s-12 22-6 20 14-24 22-20-4 18 4 16 10-14 18-12 0 12 8 10 14-8 22-8 12 4 34 0" fill="none" stroke="var(--uh-ink)" strokeWidth="2" strokeLinecap="round"/></svg>}
      <p className="uhw-ceo-role"><strong>{c.role}</strong>{c.company}</p></div>
    {c.quote && <blockquote className="uhw-quote"><span aria-hidden="true">“</span><p>{c.quote}</p></blockquote>}
  </div></section>;
}

/* ---------- photo card grids ---------- */
function PhotoCard({ card, linkLabel, small = false }: { card: Item; linkLabel?: string | undefined; small?: boolean }) {
  return <article className={`uh-card uhw-photo-card ${small ? 'small' : ''}`}>
    <SiteLink href={card.href ?? '/products'} className="uhw-photo-card-img" tabIndex={-1}><Image image={card.image} width={600} height={400} /></SiteLink>
    <div className="uhw-photo-card-body"><div><h3><SiteLink href={card.href ?? '/products'}>{card.title}</SiteLink></h3>{card.brands && <p className="uhw-brandline">{card.brands}</p>}{card.text && <p>{card.text}</p>}{linkLabel && <SiteLink className="uhw-more" href={card.href ?? '/products'}>{linkLabel}<ArrowRight size={14} aria-hidden="true" /></SiteLink>}</div><Arrow href={card.href} label={card.title} /></div>
  </article>;
}
export function CardGridPhoto({ section }: { section: PublicSection }) {
  const c = content(section); const cards = c.cards ?? []; const split = c.columns === '4+5';
  const groups = split ? [cards.slice(0, 4), cards.slice(4)] : [cards];
  return <Shell section={section} className={c.background === 'sky' ? 'sky' : ''}><Head c={c} side={c.intro && c.columns === '3' ? <p className="uhw-intro">{c.intro}</p> : undefined} />
    {groups.map((g, gi) => <div key={gi} className={`uhw-grid cols-${split ? (gi === 0 ? '4' : '5') : c.columns ?? '3'}`}>{g.map(card => <PhotoCard key={card.title} card={card} small={split && gi === 1} linkLabel={c.link_label} />)}</div>)}
  </Shell>;
}
export function MediaCards({ section }: { section: PublicSection }) {
  const c = content(section);
  return <Shell section={section} className="sky"><Head c={c} /><div className="uhw-grid cols-4">{(c.cards ?? []).map(card => <PhotoCard key={card.title} card={card} linkLabel={c.link_label} />)}</div></Shell>;
}
export function PartsStrip({ section }: { section: PublicSection }) {
  const c = content(section);
  return <Shell section={section}><Head c={c} /><div className="uhw-parts">{(c.tiles ?? []).map(t => <SiteLink key={t.label} href={t.href ?? '/products'} className="uh-card uhw-part"><Image image={t.image} width={240} height={180} /><span>{t.label}</span></SiteLink>)}</div></Shell>;
}

/* ---------- brands ---------- */
function Wordmark({ brand, big = false }: { brand: Item; big?: boolean }) {
  return brand.logo?.url ? <Image image={brand.logo} width={180} height={70} /> : <span className={`uhw-wordmark ${big ? 'big' : ''}`} style={{ color: brand.color || 'var(--uh-navy)' }}>{brand.name}</span>;
}
export function BrandWall({ section }: { section: PublicSection }) {
  const c = content(section); const brands = c.brands ?? [];
  const rows = [brands.slice(0, Math.ceil(brands.length / 2)), brands.slice(Math.ceil(brands.length / 2))].filter(r => r.length);
  return <Shell section={section} className="uhw-brand-wall"><span className="uh-eyebrow">{c.eyebrow}</span>{c.line && <p className="uhw-intro tight">{c.line}</p>}
    <div className="uhw-marquee-wrap">{rows.map((row, ri) => <div key={ri} className={`uhw-marquee ${ri ? 'rev' : ''}`} aria-label={ri ? undefined : 'Brands we supply'}>
      <div className="uhw-marquee-track">{[...row, ...row].map((b, i) => <div className="uh-card" key={`${b.name}-${i}`} aria-hidden={i >= row.length}><Wordmark brand={b} big={ri === 0} /></div>)}</div>
    </div>)}</div>
  </Shell>;
}
export function BrandExplorer({ section }: { section: PublicSection }) {
  const c = content(section); const all = c.brands ?? []; const cats = c.categories ?? [];
  const [query, setQuery] = useState(''); const [cat, setCat] = useState('');
  const shown = useMemo(() => all.filter(b => (!cat || b.group === cat) && (!query.trim() || `${b.name} ${b.category}`.toLowerCase().includes(query.trim().toLowerCase()))), [all, cat, query]);
  return <Shell section={section} className="uhw-explorer"><div className="uhw-explorer-grid">
    <aside className="uhw-explorer-side">{c.show_search !== false && <label className="uhw-search"><Search size={16} aria-hidden="true" /><span className="sr-only">{c.search_placeholder}</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder={c.search_placeholder} /></label>}
      <div className="uhw-cats" role="group" aria-label="Brand categories"><button type="button" aria-pressed={!cat} className={!cat ? 'active' : ''} onClick={() => setCat('')}><UhIcon name="globe" size={17} />{c.all_label ?? 'All Brands'}</button>
        {cats.map(k => <button type="button" key={k.label} aria-pressed={cat === k.label} className={cat === k.label ? 'active' : ''} onClick={() => setCat(k.label ?? '')}><UhIcon name={k.icon} size={17} />{k.label}</button>)}</div></aside>
    <div><div className="uhw-explorer-head"><div><span className="uh-eyebrow">{c.eyebrow}</span><h2><Hl text={c.headline} /></h2>{c.text && <p className="uhw-intro tight">{c.text}</p>}</div>{c.badge_title && <div className="uh-card uhw-badge"><UhIcon name="globe" size={28} /><div><strong>{c.badge_title}</strong><small>{c.badge_text}</small></div></div>}</div>
      <div className="uhw-brand-grid" aria-live="polite">{shown.map(b => <div className="uh-card uhw-brand-card" key={b.name}><div className="logo"><Wordmark brand={b} /></div><strong>{b.name}</strong><small>{b.category}</small></div>)}{shown.length === 0 && <p className="uhw-empty">No brands match your search.</p>}</div></div>
  </div></Shell>;
}

/* ---------- stats band ---------- */
export function StatsBand({ section }: { section: PublicSection }) {
  const c = content(section);
  return <section id={section.id} className="uhw-stats">{c.background_image?.url && <img src={c.background_image.url} alt="" aria-hidden="true" loading="lazy" />}<div className="uhw-container"><div className="uhw-stats-row">{(c.items ?? []).map(i => <div key={i.label}><UhIcon name={i.icon} size={34} /><div><strong>{i.value}</strong><span>{i.label}</span></div></div>)}</div></div></section>;
}

/* ---------- values, facilities, industries, why, process ---------- */
export function ValuesCards({ section }: { section: PublicSection }) {
  const c = content(section);
  return <Shell section={section}><Head c={c} side={c.intro ? <p className="uhw-intro">{c.intro}</p> : undefined} /><div className="uhw-grid cols-3">{(c.cards ?? []).map(k => <article className="uh-card uhw-value" key={k.title}><span className="uhw-value-icon"><UhIcon name={k.icon} size={26} /></span><h3>{k.title}</h3>{k.text && <p>{k.text}</p>}{k.checklist && k.checklist.length > 0 && <ul>{k.checklist.map(t => <li key={t}><Check size={15} aria-hidden="true" />{t}</li>)}</ul>}</article>)}</div></Shell>;
}
export function FacilityGallery({ section }: { section: PublicSection }) {
  const c = content(section);
  return <Shell section={section} className="uhw-facilities"><Head c={c} center /><div className="uhw-grid cols-4">{(c.photos ?? []).map((p, i) => <div className="uhw-facility" key={p.url ?? i}><Image image={p} width={420} height={300} /></div>)}</div>{c.caption && <p className="uhw-caption">{c.caption}</p>}</Shell>;
}
export function IndustryGrid({ section }: { section: PublicSection }) {
  const c = content(section);
  const { data: industries } = useSuspenseQuery(industriesOptions);
  return <Shell section={section}><Head c={c} side={c.intro ? <p className="uhw-intro">{c.intro}</p> : undefined} /><div className="uhw-grid cols-3">{industries.map(k => <article className="uh-card uhw-industry" key={k.id}><SiteLink className="img" href={`/industries/${k.slug}`} tabIndex={-1}><Image image={k.image} width={600} height={340} /><span className="uhw-navy-icon"><UhIcon name={k.icon} size={22} /></span></SiteLink><div className="uhw-photo-card-body"><div><h3><SiteLink href={`/industries/${k.slug}`}>{k.title}</SiteLink></h3><p>{k.text}</p></div><Arrow href={`/industries/${k.slug}`} label={k.title} /></div></article>)}</div></Shell>;
}
export function WhyChoose({ section }: { section: PublicSection }) {
  const c = content(section);
  return <Shell section={section} className="sky"><Head c={c} center /><div className="uhw-grid cols-4">{(c.items ?? []).map(i => <div className="uh-card uhw-why" key={i.title}><span className="uhw-strip-icon red"><UhIcon name={i.icon} size={24} /></span><div><strong>{i.title}</strong><small>{i.text}</small></div></div>)}</div></Shell>;
}
export function ProcessSteps({ section }: { section: PublicSection }) {
  const c = content(section); const steps = c.steps ?? [];
  return <Shell section={section}><Head c={c} center /><ol className="uhw-steps">{steps.map((s, i) => <li key={s.title}><span className="uhw-step-no">{String(i + 1).padStart(2, '0')}</span><span className="uhw-step-icon"><UhIcon name={s.icon} size={28} /></span><h3>{s.title}</h3><p>{s.text}</p>{i < steps.length - 1 && <ArrowRight className="uhw-step-arrow" size={22} aria-hidden="true" />}</li>)}</ol></Shell>;
}

/* ---------- CTA band (shared by every page, including older pages) ---------- */
export function UhCtaBand({ section }: { section: PublicSection }) {
  const c = content(section);
  return <section id={section.id} className="uhw-cta-wrap"><div className="uhw-container"><div className="uhw-cta">{c.image?.url && <img src={c.image.url} alt="" aria-hidden="true" loading="lazy" width={1200} height={608} />}
    <div><h2><Hl text={c.headline} /></h2>{c.text && <p>{c.text}</p>}</div><div className="uhw-actions"><Button link={c.button} />{c.secondary?.label && <Button link={c.secondary} outline />}</div></div></div></section>;
}

/* ---------- contact ---------- */
export function ContactForm({ section }: { section: PublicSection }) {
  const c = content(section);
  return <section id={section.id} className="uhw-section uhw-contact-form"><div className="uhw-container"><div className="uh-card uhw-form-card"><span className="uh-eyebrow">{c.eyebrow}</span><h2><Hl text={c.headline} /></h2><InquiryForm section={section} hideTitle /></div></div></section>;
}
export function OfficeCards({ section }: { section: PublicSection }) {
  const c = content(section);
  return <section id={section.id} className="uhw-section uhw-offices"><div className="uhw-container"><span className="uh-eyebrow">{c.eyebrow}</span><h2><Hl text={c.headline} /></h2>{c.intro && <p className="uhw-intro tight">{c.intro}</p>}
    <div className="uhw-office-row">{(c.offices ?? []).map(o => <article className="uh-card uhw-office" key={o.label}><Image image={o.photo} width={500} height={260} /><div><h3><MapPin size={17} aria-hidden="true" />{o.label}</h3><p>{o.address}</p>{o.phone && <a href={`tel:${o.phone.replace(/\s/g, '')}`}><Phone size={14} aria-hidden="true" />{o.phone}</a>}{o.email && <a href={`mailto:${o.email}`}><Mail size={14} aria-hidden="true" />{o.email}</a>}{o.hours && <span><Clock size={14} aria-hidden="true" />{o.hours}</span>}</div></article>)}</div>
    {c.map_image?.url && <div className="uh-card uhw-map"><Image image={c.map_image} width={1200} height={560} />{(c.pins ?? []).map(p => <span key={p.label} className="uhw-pin" style={{ left: `${p.x ?? 50}%`, top: `${p.y ?? 50}%` }}><MapPin size={26} aria-hidden="true" /><em>{p.label}</em></span>)}<div className="uhw-zoom" aria-hidden="true"><span>+</span><span>−</span></div></div>}
  </div></section>;
}
export function InfoCards({ section }: { section: PublicSection }) {
  const c = content(section); const { data: { site, footer } } = usePublishedSettings();
  const social = Object.entries(footer.social ?? site.social).filter(([k, v]) => v && k !== 'whatsapp');
  return <Shell section={section}><Head c={c} center /><div className="uhw-grid cols-4">{(c.cards ?? []).map(k => <article className="uh-card uhw-info" key={k.title}><span className="uhw-strip-icon red"><UhIcon name={k.icon} size={24} /></span><h3>{k.title}</h3>{k.lines?.map(l => /@/.test(l) ? <a key={l} href={`mailto:${l}`}>{l}</a> : /^\+?[\d\s-]{7,}$/.test(l) ? <a key={l} href={`tel:${l.replace(/\s/g, '')}`}>{l}</a> : <p key={l}>{l}</p>)}{k.social && <SocialButtons entries={social} />}</article>)}</div></Shell>;
}

export function SocialButtons({ entries }: { entries: [string, string][] }) {
  const names = entries.length ? entries : [['facebook', ''], ['linkedin', ''], ['youtube', '']] as [string, string][];
  return <div className="uhw-social">{names.map(([name, url]) => url ? <a key={name} className={name} href={url} target="_blank" rel="noreferrer" aria-label={name}>{name === 'facebook' ? 'f' : name === 'linkedin' ? 'in' : name === 'youtube' ? '▶' : name[0]}</a> : <span key={name} className={name} aria-label={`${name} (coming soon)`} role="img">{name === 'facebook' ? 'f' : name === 'linkedin' ? 'in' : '▶'}</span>)}</div>;
}

export const websiteRenderers: Record<string, (props: { section: PublicSection }) => ReactNode> = {
  hero_photo: HeroPhoto, feature_strip: FeatureStrip, about_diamond: AboutDiamond, about_company: AboutCompany, ceo_message: CeoMessage,
  card_grid_photo: CardGridPhoto, media_cards: MediaCards, parts_strip: PartsStrip, brand_wall: BrandWall, brand_explorer: BrandExplorer,
  stats_band: StatsBand, values_cards: ValuesCards, facility_gallery: FacilityGallery, industry_grid: IndustryGrid, why_choose: WhyChoose,
  process_steps: ProcessSteps, cta_band: UhCtaBand, contact_form: ContactForm, office_cards: OfficeCards, info_cards: InfoCards,
};
