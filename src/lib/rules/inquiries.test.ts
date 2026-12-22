import { describe,it,expect } from 'vitest';
import { attachmentError,isRateLimited,inquirySchema } from './inquiries';
describe('inquiry rules', () => {
 const now = Date.UTC(2026,10,9,7);
 const rows = Array.from({length:5},()=>({phone:'+880 1865562283',email:'a@example.com',created_at:new Date(now-1000).toISOString()}));
 it('allows four but blocks five per phone in one hour',()=> {expect(isRateLimited(rows.slice(0,4),{phone:'01865562283'},now)).toBe(false);expect(isRateLimited(rows,{phone:'01865562283'},now)).toBe(true);});
 it('blocks five per email even for another phone',()=>expect(isRateLimited(rows,{phone:'01912345678',email:' A@EXAMPLE.COM '},now)).toBe(true));
 it('expires the hourly window',()=>expect(isRateLimited(rows,{phone:'01865562283'},now+3600000)).toBe(false));
 it('accepts exactly 10 MB and rejects more',()=>{expect(attachmentError({name:'report.pdf',type:'application/pdf',size:10*1024*1024})).toBe(null);expect(attachmentError({name:'report.pdf',type:'application/pdf',size:10*1024*1024+1})).not.toBe(null);});
 it('only accepts PDF JPG PNG attachments',()=>{for(const [name,type] of [['a.pdf','application/pdf'],['a.jpg','image/jpeg'],['a.png','image/png']]) expect(attachmentError({name:name ?? '',type:type ?? '',size:100})).toBe(null);expect(attachmentError({name:'a.svg',type:'image/svg+xml',size:100})).not.toBe(null);expect(attachmentError({name:'a.png',type:'text/html',size:100})).not.toBe(null);});
 it('requires message on contact but not quote',()=>{const v={name:'Test',phone:'01865562283',message:''};expect(inquirySchema.safeParse({...v,type:'contact'}).success).toBe(false);expect(inquirySchema.safeParse({...v,type:'quote'}).success).toBe(true);});
});
