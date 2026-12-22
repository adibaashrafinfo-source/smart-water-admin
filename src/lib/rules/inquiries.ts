import { z } from 'zod';

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const INQUIRY_LIMIT = 5;
export const HOUR_MS = 60 * 60 * 1000;
export const inquirySchema = z.object({
  name: z.string().trim().min(1, 'Enter your full name.').max(200),
  company: z.string().trim().max(200).optional(),
  phone: z.string().trim().refine(v => /^\+?[\d\s()-]{7,25}$/.test(v), 'Enter a valid phone number.'),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email address.')]).optional(),
  interest: z.string().trim().max(500).optional(),
  city: z.string().trim().max(100).optional(),
  message: z.string().trim().max(5000).default(''),
  type: z.enum(['contact', 'quote']),
  honeypot: z.string().optional(),
  product_id: z.string().optional(),
  survey: z.object({ water_source: z.string().optional(), tds_ppm: z.number().finite().nonnegative().optional(), iron_ppm: z.number().finite().nonnegative().optional(), capacity: z.string().max(200).optional(), target_date: z.string().optional() }).optional(),
}).superRefine((v, ctx) => { if (v.type === 'contact' && !v.message) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['message'], message: 'Enter your message.' }); });
export type InquiryInput = z.input<typeof inquirySchema> & { attachment?: { id: string; url: string } | undefined };
export function normalizePhone(value: string) { const digits = value.replace(/\D/g, ''); return digits.startsWith('880') ? digits.slice(2) : digits; }
export function isRateLimited(rows: { phone?: string | undefined; email?: string | undefined; created_at?: string | undefined }[], identity: { phone: string; email?: string | undefined }, now: number) {
  const phone = normalizePhone(identity.phone), email = identity.email?.trim().toLowerCase();
  const recent = rows.filter(r => { const time = Date.parse(r.created_at ?? ''); return time > now - HOUR_MS && time <= now; });
  return recent.filter(r => normalizePhone(r.phone ?? '') === phone).length >= INQUIRY_LIMIT || Boolean(email && recent.filter(r => r.email?.trim().toLowerCase() === email).length >= INQUIRY_LIMIT);
}
export function attachmentError(file: { name: string; type: string; size: number }): string | null {
  if (file.size > MAX_ATTACHMENT_BYTES) return 'Attachments must be 10 MB or smaller.';
  const ext = file.name.split('.').pop()?.toLowerCase();
  const types: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
  if (!ext || !types[ext] || file.type !== types[ext]) return 'Choose a PDF, JPG or PNG file.';
  return null;
}
