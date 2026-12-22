import defaultSite from '@/content/default-site.json';

export type SiteSettings = typeof defaultSite.site & { logo?: ImageField; favicon?: ImageField; analytics_id?: string; default_og_image?: ImageField };
export type NavigationSettings = typeof defaultSite.navigation;
export interface ImageField { url?: string; alt: string; slot?: string; aspect?: string; image_prompt?: string; media_id?: string; focal_x?: number; focal_y?: number }
export interface SiteLink { label: string; href: string }
export interface ContentItem {
  title?: string; text?: string; value?: string; label?: string; blurb?: string;
  href?: string; icon?: string; image_slot?: string; image?: ImageField;
  bullets?: string[]; points?: string[]; brands?: string; category?: string; location?: string;
  slug?: string; summary?: string; body?: string; capacity?: string; year?: string; client_name?: string; visible?: boolean;
  fields?: (string | FormField)[];
}
export interface FormField { name: string; label: string; type: string; required?: boolean; options?: string[]; placeholder?: string; accept?: string; max_mb?: number }
export interface SectionContent {
  eyebrow?: string; headline?: string; subheadline?: string; body?: string; intro?: string;
  text?: string; paragraphs?: string[]; trust_chips?: string[]; bullets?: string[];
  primary_cta?: SiteLink; secondary_cta?: SiteLink; cta?: SiteLink; button?: SiteLink; secondary?: SiteLink;
  items?: ContentItem[]; cards?: ContentItem[]; tiles?: ContentItem[]; steps?: ContentItem[];
  brands?: string[]; reuse?: string; image?: ImageField;
  groups?: { title: string; brands: string[] }[]; filter_chips?: string[];
  form?: { title: string; fields: FormField[]; submit_label: string; success_message: string };
  success_message?: string; gallery?: ImageField[] | undefined; questions?: { question: string; answer: string }[];
}
export interface PublicSection { id: string; type: string; content: SectionContent; images?: ImageField[]; visible?: boolean; style?: { background?: string; spacing?: string; alignment?: string; width?: string } }
export interface PublishedPage {
  page: { id: string; slug: string; title: string };
  sections: PublicSection[];
  seo: { title: string; description: string; og_image?: string; noindex?: boolean };
}
export interface PublishedSettings {
  site: SiteSettings;
  header: Pick<NavigationSettings, 'top_bar' | 'header' | 'header_cta' | 'ui'> & { logo?: ImageField; logo_dark?: ImageField; sticky?: boolean };
  footer: Pick<NavigationSettings, 'footer_groups' | 'footer_bottom'> & { logo?: ImageField; about_text?: string; show_offices?: boolean; background?: string; social?: Record<string,string> };
}
export interface CmsSeed {
  pages: import('./cms-types').CmsPageRecord[];
  settings: { draft: PublishedSettings; published_snapshot: PublishedSettings };
  media: import('./cms-types').CmsMediaRecord[];
  internal?: { draft: Record<string,unknown>; published: Record<string,unknown> };
  collections?: Record<string, Record<string,unknown>[]>;
}