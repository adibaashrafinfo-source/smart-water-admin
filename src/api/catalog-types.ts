import type { CmsCatalogCategories, CmsCatalogItems, CmsMedia } from './types';
import type { ImageField, ContentItem, PublishedPage } from './public-types';
export interface CatalogCategory extends Omit<CmsCatalogCategories, 'image' | 'seo'> { image?: ImageField | undefined; seo: PublishedPage['seo'] }
export interface CatalogItem extends Omit<CmsCatalogItems, 'image' | 'seo' | 'extra_blocks' | 'specs' | 'applications' | 'brands' | 'gallery'> {
  image?: ImageField | undefined; seo: PublishedPage['seo']; category_slug: string; category_title: string;
  extra_blocks?: { title: string; text: string }[] | undefined; specs?: { label: string; value: string }[] | undefined;
  applications?: string[] | undefined; accessories?: string[] | undefined; brands?: string[] | undefined; gallery?: ImageField[] | undefined;
}
export interface PublicProject extends ContentItem { id: string; slug: string; title: string; summary?: string; body?: string; capacity?: string; year?: string; client_name?: string; gallery?: ImageField[] | undefined; visible: boolean; is_sample: boolean; seo: PublishedPage['seo'] }
export interface CatalogStore { categories: CatalogCategory[]; items: CatalogItem[] }
export type UploadResult = Pick<CmsMedia, 'id' | 'url' | 'size_bytes' | 'filename' | 'mime_type'>;
