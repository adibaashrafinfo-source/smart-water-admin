import { beforeEach,describe,it,expect } from 'vitest';
import { load,reset,save } from './db';
import { inquiries } from './inquiries';
import { catalog } from './catalog';
describe('public submission and catalog',()=>{
 beforeEach(()=>reset());
 const input={name:'Inquiry customer',company:'Water Factory',phone:'01912345678',email:'customer@example.com',interest:'RO',message:'Need a plant',type:'contact' as const};
 it('atomically creates an inquiry, Website lead and Call within 24h task',async()=>{
  const before=Date.now();const result=await inquiries.submit(input);const db=load();
  expect(db.website_inquiries?.find(i=>i.id===result.inquiry_id)?.full_name).toBe('Inquiry customer');
  const lead=db.crm_leads?.find(l=>l.inquiry_id===result.inquiry_id);expect(lead?.source).toBe('Website');expect(lead?.stage).toBe('New');
  const task=db.crm_tasks?.find(t=>t.lead_id===lead?.id);expect(task?.title).toBe('Call within 24h');expect(Date.parse(task?.due_at ?? '')-before).toBeGreaterThanOrEqual(24*3600000);expect(Date.parse(task?.due_at ?? '')-Date.now()).toBeLessThanOrEqual(24*3600000);
 });
 it('silently ignores honeypot without records',async()=>{expect(await inquiries.submit({...input,honeypot:'bot'})).toEqual({ok:true});expect(load().website_inquiries ?? []).toHaveLength(0);expect(load().crm_leads ?? []).toHaveLength(0);expect(load().crm_tasks ?? []).toHaveLength(0);});
 it('rejects sixth submission without partial records',async()=>{for(let i=0;i<5;i++)await inquiries.submit(input);await expect(inquiries.submit(input)).rejects.toMatchObject({code:'rate_limit'});expect(load().website_inquiries).toHaveLength(5);expect(load().crm_leads).toHaveLength(5);expect(load().crm_tasks).toHaveLength(5);});
 it('retains water survey on quote inquiry and lead notes',async()=>{const r=await inquiries.submit({...input,type:'quote',survey:{water_source:'Seawater',tds_ppm:1200,capacity:'10 m3/hr'}});expect(load().website_inquiries?.find(i=>i.id===r.inquiry_id)?.tds_ppm).toBe(1200);expect(load().crm_leads?.find(l=>l.inquiry_id===r.inquiry_id)?.notes).toContain('water_source: Seawater');});
 it('hides invisible items and categories',async()=>{await catalog.categories();const db=load();const item=db.catalog?.items[0];const category=db.catalog?.categories[1];if(!item || !category)throw Error('Missing seed');item.visible=false;category.visible=false;save(db);const rows=await catalog.items();expect(rows.some(i=>i.id===item.id)).toBe(false);expect(rows.some(i=>i.category_id===category.id)).toBe(false);});
 it('projects website inventory products without prices or costs',async()=>{const categories=await catalog.categories();const c=categories[0];if(!c)throw Error('Missing category');const db=load();db['products']=[{id:'p1',name:'Website pump',category_id:c.id,show_on_website:true,selling_price:999,cost_price:555},{id:'p2',name:'Internal pump',category_id:c.id,show_on_website:false}];save(db);const rows=await catalog.items({category:c.slug});const product=rows.find(i=>i.product_id==='p1');expect(product?.title).toBe('Website pump');expect(product).not.toHaveProperty('selling_price');expect(product).not.toHaveProperty('cost_price');expect(rows.some(i=>i.product_id==='p2')).toBe(false);});
});
