import type { PublishedPage, ImageField } from './public-types';
export type CmsValue = unknown;
export type CmsObject = Record<string, unknown>;
export interface CmsVersion { id: string; version_no: number; snapshot: PublishedPage; note: string; published_at: string; published_by: string }
export interface CmsPageRecord { id: string; slug: string; draft: PublishedPage; published_snapshot: PublishedPage | null; is_core?: boolean; updated_at?: string; updated_by?: string; versions?: CmsVersion[] }
export interface CmsPageSummary { id: string; title: string; slug: string; status: 'Published' | 'Draft' | 'Has unpublished changes'; is_core: boolean; updated_at: string; updated_by: string }
export interface CmsMediaRecord extends ImageField { id: string; bucket: string; url: string; filename?: string; mime_type?: string; size_bytes?: number; width?: number; height?: number; tags?: string[]; folder?: string; uploaded_by?: string; created_at?: string; original_url?: string; revision?: number }
export interface CmsField { key: string; type: string; required?: boolean; min?: number; max?: number; default?: unknown; options?: string[]; item_schema?: CmsField[]; collection?: string; multiple?: boolean; limit?: number; note?: string }
export interface CmsSchema { label: string; fields: CmsField[] }
