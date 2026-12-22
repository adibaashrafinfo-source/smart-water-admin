import { load, transaction } from './db';
import { collectionRows } from './collection-store';
import { delay, requireRoles, uid } from './util';
import { ApiError } from './model';
import { collectionError } from '@/lib/rules/collections';
import { sitemap } from './sitemap';
import { sanitizeHtml } from '@/lib/rules/sanitize';
import type { CmsObject } from '../cms-types';
const access=()=>requireRoles(['admin','content_editor']);
function clean(value: unknown): unknown {
 if(Array.isArray(value))return value.map(clean);
 if(value && typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>!['__proto__','constructor','prototype'].includes(key)).map(([k,v])=>[k,clean(v)]));
 if(typeof value==='string' && /<[^>]+>/.test(value))return sanitizeHtml(value);
 return value;
}
function dataFor(db: Parameters<Parameters<typeof transaction>[0]>[0], collection:string) {
 return (collection==='cms_catalog_categories'?db.catalog?.categories:collection==='cms_catalog_items'?db.catalog?.items:db.cms?.collections?.[collection]) as unknown as CmsObject[] | undefined;
}
export const collections={
 async inventoryLinks(){await delay();access();return (load()['products'] as {id:string;name:string}[]|undefined ?? []).map(p=>({id:p.id,name:p.name}));},
 async list({collection}:{collection:string}){await delay();access();return structuredClone(collectionRows(collection)).sort((a,b)=>Number(a['sort'] ?? 0)-Number(b['sort'] ?? 0));},
 async get({collection,id}:{collection:string;id:string}){const row=(await collections.list({collection})).find(r=>r['id']===id);if(!row)throw new ApiError('not_found','Record not found.');return row;},
 async save({collection,id,patch}:{collection:string;id?:string|undefined;patch:CmsObject}){
  await delay();const user=access();const rows=collectionRows(collection);const existing=rows.find(r=>r['id']===id);
  if(id && !existing)throw new ApiError('not_found','Record not found.');
  const key=id ?? uid('collection');const row:CmsObject={visible:true,sort:rows.length,...existing,...clean(patch) as CmsObject,id:key,updated_at:new Date().toISOString()};
  const error=collectionError(collection,row,rows);if(error)throw new ApiError('invalid_record',error);
  if(collection==='cms_catalog_items'){
   const category=collectionRows('cms_catalog_categories').find(c=>c['id']===row['category_id']);if(!category)throw new ApiError('invalid_category','Choose a valid category.');
   Object.assign(row,{category_slug:category['slug'],category_title:category['title']});
  }
  transaction(db=>{const data=dataFor(db,collection);if(!data)throw new ApiError('invalid_collection','Unknown collection.');const index=data.findIndex(r=>r['id']===key);if(index>=0)data[index]=row;else data.push(row);db.audit_log.unshift({id:uid('audit'),actor_id:user.id,actor_name:user.full_name,action:'collection_save',entity:collection,entity_id:key,summary:`Saved ${row['title'] ?? row['name']}`,created_at:new Date().toISOString()});});
  await sitemap.sync();return structuredClone(row);
 },
 async remove({collection,id}:{collection:string;id:string}){await delay();access();const rows=collectionRows(collection);if(!rows.some(r=>r['id']===id))throw new ApiError('not_found','Record not found.');if(collection==='cms_catalog_categories' && collectionRows('cms_catalog_items').some(i=>i['category_id']===id))throw new ApiError('category_in_use','Move or delete the items in this category first.');transaction(db=>{const data=dataFor(db,collection);const index=data?.findIndex(r=>r['id']===id);if(data && index!==undefined && index>=0)data.splice(index,1);});await sitemap.sync();return {ok:true};},
 async reorder({collection,ids}:{collection:string;ids:string[]}){await delay();access();const rows=collectionRows(collection);if(ids.length!==rows.length || new Set(ids).size!==rows.length || ids.some(id=>!rows.some(r=>r['id']===id)))throw new ApiError('invalid_order','Provide each record once.');transaction(db=>{const data=dataFor(db,collection);if(!data)return;data.sort((a,b)=>ids.indexOf(String(a['id']))-ids.indexOf(String(b['id'])));data.forEach((r,i)=>r['sort']=i);});return structuredClone(collectionRows(collection));},
};