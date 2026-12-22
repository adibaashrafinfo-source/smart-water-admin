import { collectionRows } from './collection-store';
import { delay } from './util';
import { compact } from './compact';
import type { CmsObject } from '../cms-types';
import type { PublicProject } from '../catalog-types';
import type { ImageField, ContentItem } from '../public-types';
import { ApiError } from './model';
export interface PublicIndustry extends ContentItem {
 id: string; slug: string; title: string; body: string; gallery: ImageField[];
 requirements: string[]; solutions: {title: string; text: string}[];
 project_title: string; project_text: string; project_image?: ImageField | undefined;
 project_facts: {label: string; value: string}[]; is_sample: boolean;
 seo: PublicProject['seo'];
}
export interface PublicBrand { id:string;name:string;group:string;logo?:ImageField|undefined;url?:string|undefined }
function visible(collection:string){return collectionRows(collection).filter(r=>r['visible']===true).sort((a,b)=>Number(a['sort'] ?? 0)-Number(b['sort'] ?? 0));}
function project(p:CmsObject):PublicProject{return compact({id:String(p['id']),slug:String(p['slug']),title:String(p['title']),category:String(p['category'] ?? ''),location:String(p['location'] ?? ''),capacity:String(p['capacity'] ?? ''),year:String(p['year'] ?? ''),client_name:String(p['client_name'] ?? ''),summary:String(p['summary'] ?? ''),body:String(p['body'] ?? ''),image:(p['cover_image'] ?? p['image']) as ImageField | undefined,gallery:(p['gallery'] ?? []) as ImageField[],visible:true,is_sample:p['is_sample']===true,seo:(p['seo'] ?? {title:`${p['title']} | Smart Water & Technologies`,description:String(p['summary'] ?? '')}) as PublicProject['seo']});}
export const publicCollections={
 async brands():Promise<PublicBrand[]>{await delay();return structuredClone(visible('cms_brands').map(b=>({id:String(b['id']),name:String(b['name']),group:String(b['group'] ?? b['grp'] ?? ''),logo:b['logo'] as ImageField | undefined,url:b['url'] as string | undefined})));},
 async industries():Promise<PublicIndustry[]>{await delay();return structuredClone(visible('cms_industries').map(i=>compact({id:String(i['id']),slug:String(i['slug']),title:String(i['title']),text:String(i['text'] ?? ''),icon:String(i['icon'] ?? ''),image:i['image'] as ImageField | undefined,body:String(i['body'] ?? ''),gallery:(i['gallery'] ?? []) as ImageField[],requirements:(i['requirements'] ?? []) as string[],solutions:(i['solutions'] ?? []) as PublicIndustry['solutions'],project_title:String(i['project_title'] ?? ''),project_text:String(i['project_text'] ?? ''),project_image:i['project_image'] as ImageField | undefined,project_facts:(i['project_facts'] ?? []) as PublicIndustry['project_facts'],is_sample:i['is_sample']===true,seo:(i['seo'] ?? {title:`${i['title']} | Smart Water & Technologies`,description:String(i['text'] ?? '')}) as PublicProject['seo']})));},
 async industry({slug}:{slug:string}):Promise<PublicIndustry>{const row=(await publicCollections.industries()).find(i=>i.slug===slug);if(!row)throw new ApiError('not_found','This industry is not available.');return row;},
 async projects({featured=false}:{featured?:boolean}={}):Promise<PublicProject[]>{await delay();return structuredClone(visible('cms_projects').filter(p=>!featured || p['featured']===true).map(project));},
};