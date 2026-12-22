import spec from '../../../docs/04-cms.json';
import type { CmsSchema, CmsField, CmsObject } from '@/api/cms-types';
import type { PublicSection } from '@/api/public-types';
export const sectionSchemas = spec.section_types as Record<string,CmsSchema>;
export const globalSchemas = spec.global_editors as unknown as Record<string,{ fields: CmsField[] }>;
export const tokens = ['red','maroon','teal','navy','ink','white','bg'];
export const titleCase = (s: string) => s.replaceAll('_',' ').replace(/\b\w/g,c => c.toUpperCase());
export function fieldValue(section: PublicSection, key: string): unknown {
 const content = section.content as CmsObject;
 const imageKeys = ['hero_main','hero_diamond_1','hero_diamond_2','hero_diamond_3'];
 if (imageKeys.includes(key)) return section.images?.find(i=>i.slot === key);
 if (key === 'background' && section.type === 'page_hero' || key === 'image' && ['about_split','rich_text_split'].includes(section.type)) return section.images?.[0] ?? content[key];
 if ((section.type === 'contact_split' || section.type === 'contact_form') && section.content.form) {
  if (key === 'subject_options') return section.content.form.fields.find(f=>f.name==='interest')?.options;
  if (key === 'industry_options') return section.content.form.fields.find(f=>f.name==='industry')?.options;
  if (key === 'form_title') return section.content.form.title;
  if (key === 'submit_label' || key === 'success_message') return section.content.form[key];
  if (key === 'interest_options') return section.content.form.fields.find(f=>f.name==='interest')?.options;
 }
 if (key==='projects' && ['project_grid','project_cards'].includes(section.type)) return content['projects'] ?? [];
 if (key==='images' && section.type==='gallery') return section.content.gallery ?? section.images ?? [];
 if (key==='items' && section.type==='faq') return section.content.questions?.map(q=>({q:q.question,a:q.answer})) ?? [];
 return content[key];
}
export function updateField(section: PublicSection,key: string,value: unknown): PublicSection {
 const next=structuredClone(section), c=next.content as CmsObject;
 if (['hero_main','hero_diamond_1','hero_diamond_2','hero_diamond_3'].includes(key)) {next.images=(next.images ?? []).filter(i=>i.slot!==key);if(value)next.images.push({...value as import('@/api/public-types').ImageField,slot:key});}
 else if (key==='background' && next.type==='page_hero' || key==='image' && ['about_split','rich_text_split'].includes(next.type)) next.images=value?[value as import('@/api/public-types').ImageField]:[];
 else if((next.type==='contact_split' || next.type==='contact_form') && next.content.form && ['form_title','submit_label','success_message','interest_options','subject_options','industry_options'].includes(key)) {if(key==='form_title')next.content.form.title=String(value);else if(['interest_options','subject_options','industry_options'].includes(key)){const f=next.content.form.fields.find(f=>f.name===(key==='industry_options'?'industry':'interest'));if(f)f.options=value as string[];}else next.content.form[key as 'submit_label'|'success_message']=String(value);}
 else if(key==='projects' && ['project_grid','project_cards'].includes(next.type)) c['projects']=value;
 else if(key==='images' && next.type==='gallery')next.content.gallery=value as import('@/api/public-types').ImageField[];
 else if(key==='items' && next.type==='faq')next.content.questions=(value as {q:string;a:string}[]).map(q=>({question:q.q,answer:q.a}));
 else c[key]=value;
 return next;
}
