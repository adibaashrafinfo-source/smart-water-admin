import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Mail, Phone, X, ChevronDown, MessageCircle, ArrowRight, MapPin, Search, Globe, ChevronUp, LogIn } from 'lucide-react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { usePublishedSettings } from '@/hooks/usePublishedPage';
import { SiteLink } from './SiteLink';
import type { ImageField, SiteSettings } from '@/api/public-types';
import { JsonLd, organizationData } from './StructuredData';
import { Image } from './Image';
import { SocialButtons } from './WebsiteSections';
import logoAsset from '@/assets/uh-logo.png.asset.json';
import filtrationPhoto from '@/assets/hero-premium-filtration.jpg';
import { useSuspenseQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { categoriesOptions } from '@/hooks/useCatalog';
import { Button } from '@/components/ui/button';

function Logo({ site, image, footer = false }: { site: SiteSettings; image?: ImageField | undefined; footer?: boolean }) {
  const logo = image?.url ? image : site.logo?.url ? site.logo : { url: logoAsset.url, alt: site.name };
  return <SiteLink href="/" className={`uhw-logo ${footer ? 'footer' : ''}`} aria-label={`${site.name} home`}><Image image={{ ...logo, alt: logo.alt || site.name }} width={120} height={124} eager={!footer} />{!footer && <span className="uhw-logo-text" aria-hidden="true"><b>UH</b> Technologies</span>}</SiteLink>;
}
type NavLink = { label: string; href: string; visible?: boolean; children?: NavLink[] };
const shown = (l: { visible?: boolean }) => l.visible !== false;

/** Adds `uhw-in` to each section (and its cards) as it scrolls into view. Content that loads later is picked up too. */
function useScrollReveal(ref: RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('uhw-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    const scan = () => root.querySelectorAll<HTMLElement>('section:not([data-reveal])').forEach(el => {
      el.dataset['reveal'] = '';
      if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('uhw-in'); else io.observe(el);
    });
    scan();
    const mo = new MutationObserver(scan); mo.observe(root, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [ref, key]);
}

export function PublicLayout({ children }: { children: ReactNode }) {
  const { data: { site, header, footer } } = usePublishedSettings();
  const { data: categories } = useSuspenseQuery(categoriesOptions);
  const { data: services } = useSuspenseQuery({ queryKey: ['catalog', 'menu-services'], queryFn: () => api.catalog.items({ category: 'systems-and-plants' }) });
  const [open, setOpen] = useState(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const [mobileProductsOpen, setMobileProductsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const pathname = useLocation({ select: s => s.pathname });
  useScrollReveal(mainRef, pathname);
  const phone = `tel:${site.phone.replace(/\s/g, '')}`;
  const whatsapp = `https://wa.me/${site.social.whatsapp}`;
  const nav = (header.header as NavLink[]).filter(shown);
  const allLinks = useMemo(() => {
    const links = [...nav.flatMap(n => [n, ...(n.children ?? []).filter(shown)]), ...footer.footer_groups.flatMap(g => g.links)];
    return links.filter((l, i) => links.findIndex(x => x.href === l.href) === i);
  }, [nav, footer.footer_groups]);
  const results = query.trim() ? allLinks.filter(l => l.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8) : allLinks.slice(0, 8);

  useEffect(() => { setOpen(false); setProductsOpen(false); setSearchOpen(false); setQuery(''); }, [pathname]);
  useEffect(() => { if (!open) setMobileProductsOpen(false); }, [open]);
  useEffect(() => { const on = () => setScrolled(window.scrollY > 500); on(); window.addEventListener('scroll', on, { passive: true }); return () => window.removeEventListener('scroll', on); }, []);
  useEffect(() => { if (searchOpen) searchRef.current?.focus(); }, [searchOpen]);
  useEffect(() => {
    if (!open && !searchOpen) return;
    const previous = document.body.style.overflow;
    if (open) document.body.style.overflow = 'hidden';
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); setSearchOpen(false); } };
    document.addEventListener('keydown', close);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', close); };
  }, [open, searchOpen]);
  const isActive = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href));
  const social = Object.entries(footer.social ?? site.social).filter(([k]) => k !== 'whatsapp') as [string, string][];
  const closeMobileMenu = () => { setOpen(false); setMobileProductsOpen(false); };
  const productShowcase = (close: () => void) => <div className="uhw-mega-showcase">
    <SiteLink className="uhw-mega-photo" href="/products/systems-and-plants" onClick={close}><Image image={categories.find(c => c.slug === 'systems-and-plants')?.image} width={600} height={340} /><div><small>Engineered for your industry</small><strong>Water Treatment Systems</strong><span>Explore systems<ArrowRight size={16} /></span></div></SiteLink>
    <SiteLink className="uhw-mega-photo" href="/products/filtration-media-and-chemicals" onClick={close}><Image image={{ url: filtrationPhoto, alt: 'Green industrial filtration vessels and pipework' }} width={600} height={340} /><div><small>Filtration & purification</small><strong>Filtration Solutions</strong><span>Explore the collection<ArrowRight size={16} /></span></div></SiteLink>
  </div>;

  return <div className="public-site uh-site">
    <JsonLd data={organizationData(site)} />
    <a href="#main" className="uhw-skip">{header.ui.skip}</a>
    <header className={`uhw-header ${header.sticky === false ? 'static' : ''}`}><div className="uhw-container uhw-header-inner">
      <Logo site={site} image={header.logo} />
      <nav aria-label="Main navigation" className="uhw-nav">{nav.map(item => <div className={`uhw-nav-item ${item.children?.length ? 'has-menu' : ''}`} key={item.href} onMouseEnter={() => { if (item.children?.length) setProductsOpen(true); }} onMouseLeave={() => { if (item.children?.length) setProductsOpen(false); }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setProductsOpen(false); }} onKeyDown={event => { if (event.key === 'Escape') setProductsOpen(false); }}>
        <SiteLink href={item.href} className={isActive(item.href) ? 'active' : ''} aria-current={isActive(item.href) ? 'page' : undefined}>{item.label}</SiteLink>
        {item.children && item.children.length > 0 && <><Button variant="ghost" size="icon" className="uhw-caret" aria-label={`${item.label} menu`} aria-expanded={productsOpen} aria-controls="services-mega-menu" onClick={() => setProductsOpen(!productsOpen)}><ChevronDown size={13} /></Button>
          {productsOpen && <div className="uhw-dropdown uhw-mega" id="services-mega-menu">
            <div className="uhw-mega-list"><span className="uh-eyebrow">Systems & Services</span>{services.map((child, index) => <SiteLink key={child.id} href={`/products/${child.category_slug}/${child.slug}`} onClick={() => setProductsOpen(false)}><span className="uhw-mega-index" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><span className="uhw-mega-title">{child.title}</span><ArrowRight size={14} /></SiteLink>)}</div>
            <div className="uhw-mega-categories"><span className="uh-eyebrow">Product Collections</span>{item.children.filter(shown).map(child => <SiteLink key={child.href} href={child.href} onClick={() => setProductsOpen(false)}><span className="uhw-mega-title">{child.label}</span><ArrowRight size={14} /></SiteLink>)}<SiteLink className="uhw-mega-all" href="/products" onClick={() => setProductsOpen(false)}>View all products<ArrowRight size={16} /></SiteLink></div>
            {productShowcase(() => setProductsOpen(false))}
          </div>}</>}
      </div>)}</nav>
      <div className="uhw-header-tools">
        <button type="button" className="uhw-round" aria-label={header.ui.search} aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)}><Search size={16} /></button>
        <SiteLink href="/admin/login" className="uhw-login"><LogIn size={15} />Login</SiteLink>
        <SiteLink href={header.header_cta.href} className="uh-btn uh-btn-red uhw-header-cta">{header.header_cta.label}<ArrowRight size={15} /></SiteLink>
        <button type="button" className={`uhw-round uhw-burger ${open ? 'open' : ''}`} aria-label={open ? header.ui.close_menu : header.ui.menu} aria-expanded={open} aria-controls="site-mobile-menu" onClick={() => setOpen(!open)}><span /><span /><span /></button>
      </div>
    </div>
      {searchOpen && <div className="uhw-search-pop" role="dialog" aria-label={header.ui.search}><div className="uhw-container"><form onSubmit={e => { e.preventDefault(); const first = results[0]; if (first) void navigate({ to: first.href as '/' }); }}><Search size={18} aria-hidden="true" /><input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder={header.ui.search_placeholder} aria-label={header.ui.search_placeholder} /><button type="button" className="uhw-round" aria-label={header.ui.close_menu} onClick={() => setSearchOpen(false)}><X size={16} /></button></form>
        <div className="uhw-search-results">{results.map(r => <SiteLink key={r.href} href={r.href}>{r.label}<ArrowRight size={14} /></SiteLink>)}{results.length === 0 && <p>{header.ui.no_results}</p>}</div></div></div>}
    </header>
    <nav className={`uhw-drawer ${open ? 'open' : ''}`} id="site-mobile-menu" aria-label="Mobile navigation" inert={!open} aria-hidden={!open}>{nav.map((item, n) => <div key={item.href} style={{ '--i': n } as CSSProperties}>
      {item.children?.length ? <>
        <Button variant="ghost" className={`uhw-mobile-products-toggle ${mobileProductsOpen ? 'expanded' : ''}`} aria-expanded={mobileProductsOpen} aria-controls="mobile-products-panel" onClick={() => setMobileProductsOpen(value => !value)}>{item.label}<ChevronDown size={18} aria-hidden="true" /></Button>
        {mobileProductsOpen && <div id="mobile-products-panel" className="uhw-mobile-products-panel">
          {productShowcase(closeMobileMenu)}
          <span className="uh-eyebrow">Product Collections</span>
          {item.children.filter(shown).map(child => <SiteLink key={child.href} href={child.href} onClick={closeMobileMenu}>{child.label}<ArrowRight size={16} /></SiteLink>)}
          <span className="uh-eyebrow">Systems & Services</span>
          {services.map(child => <SiteLink key={child.id} href={`/products/${child.category_slug}/${child.slug}`} onClick={closeMobileMenu}>{child.title}<ArrowRight size={16} /></SiteLink>)}
          <SiteLink className="uhw-mobile-view-all" href={item.href} onClick={closeMobileMenu}>View all products<ArrowRight size={16} /></SiteLink>
        </div>}
      </> : <SiteLink href={item.href} className={isActive(item.href) ? 'active' : ''} onClick={closeMobileMenu}>{item.label}<ArrowRight size={16} /></SiteLink>}
    </div>)}<SiteLink href={header.header_cta.href} className="uh-btn uh-btn-red" onClick={closeMobileMenu}>{header.header_cta.label}<ArrowRight size={15} /></SiteLink><SiteLink href="/admin/login" className="uhw-login drawer" onClick={closeMobileMenu}><LogIn size={15} />Login</SiteLink></nav>
    <div className={`uhw-drawer-scrim ${open ? 'open' : ''}`} aria-hidden="true" onClick={() => setOpen(false)} />
    <main id="main" ref={mainRef}>{children}</main>
    <footer className="uhw-footer"><div className="uhw-container uhw-footer-grid">
      <div className="uhw-footer-brand"><Logo site={site} image={footer.logo} footer /><p>{footer.about_text ?? site.seo_defaults.description}</p><SocialButtons entries={social.filter(([, v]) => v)} /></div>
      {footer.footer_groups.map(group => <div className="uhw-footer-links" key={group.title}><h3>{group.title}</h3>{group.links.map(link => <SiteLink href={link.href} key={link.href + link.label}>{link.label}</SiteLink>)}</div>)}
      {footer.show_offices !== false && <div className="uhw-footer-contact"><h3>{header.ui.contact_us}</h3>
        {site.offices.map(o => <p key={o.id}><MapPin size={15} aria-hidden="true" /><span><strong>{o.label}</strong>{o.address}</span></p>)}
        <a href={phone}><Phone size={15} aria-hidden="true" />{site.phone}</a><a href={`mailto:${site.email}`}><Mail size={15} aria-hidden="true" />{site.email}</a><a href={`https://${site.domain}`} target="_blank" rel="noreferrer"><Globe size={15} aria-hidden="true" />{site.domain}</a></div>}
    </div><div className="uhw-footer-bottom"><div className="uhw-container"><span>{footer.footer_bottom.copyright}</span><span>{footer.footer_bottom.extra}</span></div></div></footer>
    {scrolled && <button type="button" className="uhw-top" aria-label={header.ui.back_to_top} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><ChevronUp size={20} /></button>}
    {site.social.whatsapp && <Button asChild size="icon" className="uhw-whatsapp"><a href={whatsapp} target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp" title="Chat on WhatsApp"><svg viewBox="0 0 32 32" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M16 .9A15.1 15.1 0 0 0 3 23.7L.9 31l7.6-2A15.1 15.1 0 1 0 16 .9zm0 27.4c-2.3 0-4.5-.6-6.4-1.8l-.5-.3-4.5 1.2 1.2-4.4-.3-.5a12.3 12.3 0 1 1 10.5 5.8zm6.8-9.2c-.4-.2-2.2-1.1-2.5-1.2-.4-.1-.6-.2-.9.2-.3.4-1 1.2-1.2 1.4-.2.2-.4.3-.8.1-.4-.2-1.6-.6-3-1.9-1.1-1-1.9-2.2-2.1-2.6-.2-.4 0-.6.2-.8l.6-.7c.2-.2.3-.4.4-.6.1-.2 0-.5 0-.7-.1-.2-.9-2.1-1.2-2.8-.3-.7-.6-.6-.9-.6h-.8c-.3 0-.7.1-1 .5-.4.4-1.3 1.3-1.3 3.1s1.4 3.6 1.6 3.8c.2.3 2.7 4.1 6.5 5.7.9.4 1.6.6 2.2.8.9.3 1.7.2 2.3.2.7-.1 2.2-.9 2.5-1.8.3-.9.3-1.6.2-1.8-.1-.2-.3-.3-.7-.5z"/></svg></a></Button>}
    <div className="uhw-mobile-bar"><a href={phone}><Phone size={18} />{header.ui.call}</a><a href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={19} />{header.ui.whatsapp}</a></div>
  </div>;
}
