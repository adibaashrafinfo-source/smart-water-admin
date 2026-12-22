import { usePublishedPage, usePublishedSettings } from '@/hooks/usePublishedPage';
import { Button } from '@/components/ui/button';
import { ArrowUpRight, Mail, Phone } from 'lucide-react';
import { SiteLink } from './SiteLink';

// Navigation destinations are reserved now; full pages and forms belong to Prompt 3.
export function UpcomingPage({ slug, detail }: { slug: string; detail?: string }) {
  const { data: page } = usePublishedPage(slug);
  const { data: { site, header } } = usePublishedSettings();
  return <><section className="site-page-hero"><div className="site-container"><span className="site-eyebrow">{site.name}</span><h1>{detail ?? page.page.title}</h1><p>{header.ui.coming_soon}</p></div></section><section className="site-section"><div className="site-container site-upcoming"><h2>{header.ui.contact_team}</h2><a href={`tel:${site.phone.replace(/\s/g,'')}`}><Phone size={20} />{site.phone}</a><a href={`mailto:${site.email}`}><Mail size={20} />{site.email}</a><Button asChild variant="outline"><SiteLink href="/">{header.header[0]?.label}<ArrowUpRight /></SiteLink></Button></div></section></>;
}