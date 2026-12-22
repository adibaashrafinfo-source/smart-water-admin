import { inquirySchema, isRateLimited, type InquiryInput } from '@/lib/rules/inquiries';
import { compact } from './compact';
import { load, transaction } from './db';
import { delay, uid, requireRoles, toPublic } from './util';
import { ApiError } from './model';
import { inquiryStatuses, csvCell } from '@/lib/rules/collections';
import type { WebsiteInquiries } from '../types';
const access=()=>requireRoles(['admin','content_editor','sales_manager']);
export interface InquiryFilters { q?:string;status?:string;kind?:string;assigned_to?:string }
function filtered(filters:InquiryFilters={}){return (load().website_inquiries ?? []).filter(i=>(!filters.status || i.status===filters.status) && (!filters.kind || i.kind===filters.kind) && (!filters.assigned_to || i.assigned_to===filters.assigned_to) && (!filters.q || `${i.full_name} ${i.company ?? ''} ${i.phone ?? ''} ${i.interest ?? ''}`.toLowerCase().includes(filters.q.toLowerCase()))).sort((a,b)=>(b.created_at ?? '').localeCompare(a.created_at ?? ''));}
export const inquiries = {
  async list({filters={}}:{filters?:InquiryFilters}={}){await delay();access();return structuredClone(filtered(filters));},
  async get({id}:{id:string}){await delay();access();const row=filtered().find(i=>i.id===id);if(!row)throw new ApiError('not_found','Inquiry not found.');return structuredClone(row);},
  async assignees(){await delay();access();return load().users.filter(u=>u.is_active && u.roles.some(r=>['admin','sales_manager','sales_executive'].includes(r))).map(toPublic);},
  async lead({id}:{id:string}){await delay();requireRoles(['admin','sales_manager']);const lead=load().crm_leads?.find(l=>l.id===id);if(!lead)throw new ApiError('not_found','Lead not found.');return structuredClone(lead);},
  async assign({id,user_id}:{id:string;user_id:string}){await delay();access();const user=load().users.find(u=>u.id===user_id && u.is_active && u.roles.some(r=>['admin','sales_manager','sales_executive'].includes(r)));if(!user)throw new ApiError('invalid_assignee','Choose an active sales team member.');transaction(db=>{const row=db.website_inquiries?.find(i=>i.id===id);if(!row)throw new ApiError('not_found','Inquiry not found.');row.assigned_to=user_id;if(row.status==='new')row.status='in_progress';const lead=db.crm_leads?.find(l=>l.id===row.lead_id);if(lead)lead.owner_id=user_id;db.crm_tasks?.filter(t=>t.lead_id===row.lead_id && t.status==='Open').forEach(t=>t.assignee_id=user_id);});return inquiries.get({id});},
  async setStatus({id,status}:{id:string;status:NonNullable<WebsiteInquiries['status']>}){await delay();access();if(!inquiryStatuses.includes(status))throw new ApiError('invalid_status','Choose a valid status.');transaction(db=>{const row=db.website_inquiries?.find(i=>i.id===id);if(!row)throw new ApiError('not_found','Inquiry not found.');row.status=status;});return inquiries.get({id});},
  async markSpam({id}:{id:string}){return inquiries.setStatus({id,status:'spam'});},
  async exportCsv({filters={}}:{filters?:InquiryFilters}={}){await delay();access();const keys=['created_at','full_name','company','phone','email','interest','kind','status','assigned_to','lead_id','message'] as const;return '\uFEFF'+[keys.map(csvCell).join(','),...filtered(filters).map(i=>keys.map(k=>csvCell(i[k])).join(','))].join('\r\n');},
  async submit(input: InquiryInput): Promise<{ ok: true; inquiry_id?: string }> {
    await delay();
    if (input.honeypot?.trim()) return { ok: true };
    const parsed = inquirySchema.safeParse(input);
    if (!parsed.success) throw new ApiError('invalid_input', parsed.error.issues[0]?.message ?? 'Check your details.');
    const v = parsed.data, now = Date.now(), created_at = new Date(now).toISOString();
    return transaction(db => {
      const rows = db.website_inquiries ??= [];
      if (isRateLimited(rows, v, now)) throw new ApiError('rate_limit', 'You have sent five inquiries in the last hour. Please try again later or call us.');
      if (input.attachment && !db.inquiry_media?.some(m => m.id === input.attachment?.id && m.url === input.attachment?.url)) throw new ApiError('invalid_attachment', 'Please upload your attachment again.');
      const inquiry_id = uid('inq'), lead_id = uid('lead'), survey = v.survey ?? {};
      const branch = db.branches.find(b => b.name.toLowerCase().includes((v.city ?? 'Dhaka').toLowerCase()));
      const owner = db.users.find(u => u.is_active && u.roles.includes('sales_manager')) ?? db.users.find(u => u.is_active && u.roles.includes('admin'));
      const due_at = new Date(now + 24 * 60 * 60 * 1000).toISOString();
      rows.push(compact({ id: inquiry_id, kind: v.type, full_name: v.name, company: v.company, phone: v.phone, email: v.email, interest: v.interest, city: v.city, message: v.message, ...survey, attachment_path: input.attachment?.url, product_id: v.product_id, status: 'new', lead_id, created_at, source_page: v.type === 'quote' ? '/request-quote' : '/contact' }));
      (db.crm_leads ??= []).push(compact({ id: lead_id, company: v.company || v.name, contact_person: v.name, phone: v.phone, email: v.email, source: 'Website', stage: 'New', product_interest: v.interest, expected_capacity: survey.capacity, branch_id: branch?.id, owner_id: owner?.id, inquiry_id, next_followup_at: due_at, notes: [v.message, ...Object.entries(survey).filter(([,value]) => value !== undefined && value !== '').map(([key,value]) => `${key}: ${value}`), input.attachment ? `Attachment: ${input.attachment.url}` : ''].filter(Boolean).join('\n'), is_demo: true, created_at, updated_at: created_at }));
      (db.crm_tasks ??= []).push(compact({ id: uid('task'), title: 'Call within 24h', type: 'Call', due_at, assignee_id: owner?.id, lead_id, status: 'Open', created_at }));
      return { ok: true, inquiry_id };
    });
  },
};
