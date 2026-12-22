import type { CmsField } from '@/api/cms-types';
const f=(key:string,type='text',extra:Partial<CmsField>={}):CmsField=>({key,type,...extra});
const base=[f('sort','number'),f('visible','boolean',{default:true})];
const seo=f('seo','object',{item_schema:[f('title'),f('description','textarea'),f('noindex','boolean')]});
export const collectionSchemas:Record<string,CmsField[]>={
 cms_catalog_categories:[f('title','text',{required:true}),f('slug','text',{required:true}),f('intro','textarea'),f('image','image'),...base,seo],
 cms_catalog_items:[f('category_id','category'),f('title','text',{required:true}),f('slug','text',{required:true}),f('summary','textarea'),f('body','richtext'),f('extra_blocks','repeater',{item_schema:[f('title'),f('text','textarea')]}),f('specs','repeater',{item_schema:[f('label'),f('value')]}),f('applications','repeater',{item_schema:[f('text')]}),f('brands','collection_ref',{collection:'cms_brands',multiple:true}),f('image','image'),f('gallery','image_list'),f('product_id','inventory'),...base,f('featured','boolean'),seo],
 cms_industries:[f('title','text',{required:true}),f('slug','text',{required:true}),f('text','textarea'),f('body','richtext'),f('image','image'),f('gallery','image_list'),f('requirements','repeater',{item_schema:[f('text')]}),f('solutions','repeater',{item_schema:[f('title'),f('text','textarea')]}),f('project_title'),f('project_text','textarea'),f('project_image','image'),f('project_facts','repeater',{item_schema:[f('label'),f('value')]}),f('is_sample','boolean'),f('icon','icon'),...base,seo],
 cms_brands:[f('name','text',{required:true}),f('logo','image'),f('group'),f('url'),...base],
 cms_projects:[f('title','text',{required:true}),f('slug','text',{required:true}),f('category'),f('location'),f('capacity'),f('year'),f('client_name'),f('summary','textarea'),f('body','richtext'),f('cover_image','image'),f('gallery','image_list'),f('featured','boolean'),f('is_sample','boolean'),...base,seo],
};