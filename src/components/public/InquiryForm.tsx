import { useState } from 'react';
import { useForm, type Path } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useSearch } from '@tanstack/react-router';
import { ArrowRight, ArrowLeft, CheckCircle2, Paperclip, Loader2, MapPin, Phone, Mail, Droplets, ShieldCheck } from 'lucide-react';
import { api } from '@/api';
import { attachmentError } from '@/lib/rules/inquiries';
import type { PublicSection, FormField } from '@/api/public-types';
import { usePublishedPage, usePublishedSettings } from '@/hooks/usePublishedPage';
import { Button } from '@/components/ui/button';
import { Image } from './Image';

const formSchema = z.object({
  full_name: z.string().trim().min(1, 'Enter your full name.').max(200), company: z.string().max(200),
  phone: z.string().trim().refine(v => /^\+?[\d\s()-]{7,25}$/.test(v), 'Enter a valid phone number.'),
  email: z.union([z.literal(''),z.string().email('Enter a valid email address.')]), city: z.string(), interest: z.string(),
  message: z.string().max(5000), water_source: z.string(),
  tds_ppm: z.string().refine(v => !v || (Number.isFinite(Number(v)) && Number(v) >= 0), 'Enter a non-negative number.'),
  iron_ppm: z.string().refine(v => !v || (Number.isFinite(Number(v)) && Number(v) >= 0), 'Enter a non-negative number.'),
  capacity: z.string().max(200), target_date: z.string(), honeypot: z.string(), industry: z.string(),
});
type Values = z.infer<typeof formSchema>;
const defaults: Values = { full_name: '', company: '', phone: '', email: '', city: '', interest: '', message: '', water_source: '', tds_ppm: '', iron_ppm: '', capacity: '', target_date: '', honeypot: '', industry: '' };

export function InquiryForm({ section, quote = false, hideTitle = false }: { section: PublicSection; quote?: boolean; hideTitle?: boolean }) {
  const { data: { header: { ui } } } = usePublishedSettings();
  const { data: contact } = usePublishedPage('/contact');
  const baseFields = contact.sections.find(s => s.type === 'contact_split' || s.type === 'contact_form')?.content.form?.fields ?? [];
  const search = useSearch({ strict: false }) as { item?: string; product_id?: string };
  const emailRequired = !quote && Boolean(section.content.form?.fields.some(f => f.name === 'email' && f.required));
  const schema = quote ? formSchema : formSchema.refine(v => Boolean(v.message.trim()), { path: ['message'], message: 'Enter your message.' }).refine(v => !emailRequired || Boolean(v.email.trim()), { path: ['email'], message: 'Enter your email address.' }).superRefine((v, ctx) => {
    // Any other CMS field marked required (e.g. Subject) must be filled.
    for (const f of section.content.form?.fields ?? []) {
      if (!f.required || ['full_name', 'phone', 'email', 'message'].includes(f.name)) continue;
      const val = (v as Record<string, string>)[f.name];
      if (typeof val === 'string' && !val.trim()) ctx.addIssue({ code: 'custom', path: [f.name], message: `Select ${f.label.toLowerCase()}.` });
    }
  });
  const { register, handleSubmit, trigger, reset, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { ...defaults, interest: quote ? search.item ?? '' : '' }, shouldUnregister: false });
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<{ id?: string | undefined } | null>(null);
  const steps = section.content.steps ?? [];
  const stepFields = steps[step]?.fields ?? [];
  const fields = quote ? stepFields.map(f => typeof f === 'string' ? baseFields.find(b => b.name === f) : f).filter((f): f is FormField => Boolean(f)) : section.content.form?.fields ?? [];
  async function submit(v: Values) {
    setError('');
    try {
      // Honeypots must not upload files or create any records.
      const attachment = file && !v.honeypot ? await api.media.upload(file, { bucket: 'inquiry-files' }) : undefined;
      const result = await api.inquiries.submit({ name: v.full_name, company: v.company, phone: v.phone, email: v.email, interest: v.interest, city: v.city, message: v.industry ? `Industry: ${v.industry}\n${v.message}` : v.message, type: quote ? 'quote' : 'contact', honeypot: v.honeypot, product_id: quote ? search.product_id : undefined, attachment, survey: quote ? { water_source: v.water_source, tds_ppm: v.tds_ppm ? Number(v.tds_ppm) : undefined, iron_ppm: v.iron_ppm ? Number(v.iron_ppm) : undefined, capacity: v.capacity, target_date: v.target_date } : undefined });
      setSuccess({ id: result.inquiry_id });
      requestAnimationFrame(() => document.querySelector('.site-form-success')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Please try again.'); }
  }
  if (success) return <div className="site-form-success" role="status"><CheckCircle2 size={46} /><h2>{section.content.success_message ?? section.content.form?.success_message}</h2>{success.id && <p>{ui.reference}: <strong>{success.id.replace(/^inq-/, 'INQ-').toUpperCase()}</strong></p>}<Button variant="outline" onClick={() => { reset(defaults); setStep(0); setFile(null); setSuccess(null); }}>{ui.another_inquiry}</Button></div>;
  return <form className="site-inquiry-form" onSubmit={handleSubmit(submit)} noValidate>
    {!quote && !hideTitle && <h2>{section.content.form?.title}</h2>}
    {quote && <><ol className="site-form-steps">{steps.map((s,i) => <li key={s.title} aria-current={i === step ? 'step' : undefined} className={i === step ? 'active' : i < step ? 'complete' : ''}><span>{i < step ? <CheckCircle2 size={18} /> : i+1}</span><strong>{s.title}</strong></li>)}</ol><div className="uhw-form-stage"><span className="uh-eyebrow">Step {String(step + 1).padStart(2, '0')} / {String(steps.length).padStart(2, '0')}</span><h2>{steps[step]?.title}</h2></div></>}
    {quote && search.item && <p className="site-selected-product">{ui.selected_product}: <strong>{search.item}</strong></p>}
    <div className="site-form-grid">{fields.map(f => {
      if (f.type === 'file') return <div className="site-field wide" key={f.name}><label htmlFor="inquiry-attachment"><Paperclip size={16} />{f.label}</label><input id="inquiry-attachment" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={e => { const next = e.target.files?.[0]; const problem = next ? attachmentError(next) : null; setError(problem ?? ''); setFile(problem ? null : next ?? null); if (problem) e.target.value = ''; }} /><small>{ui.attachment_hint}</small></div>;
      const name = f.name as Path<Values>, fieldError = errors[name];
      const options = f.options ?? [];
      const prefill = f.name === 'interest' && search.item && !options.includes(search.item) ? [search.item] : [];
      return <div className={`site-field ${f.type === 'textarea' ? 'wide' : ''}`} key={f.name}><label htmlFor={`inquiry-${f.name}`}>{f.label}{f.required && <span aria-hidden="true"> *</span>}</label>
        {f.type === 'textarea' ? <textarea id={`inquiry-${f.name}`} rows={4} {...register(name)} aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? `${f.name}-error` : undefined} /> : f.type === 'select' ? <select id={`inquiry-${f.name}`} {...register(name)}><option value="">{ui.select_option}</option>{[...prefill,...options].map(o => <option key={o}>{o}</option>)}</select> : <input id={`inquiry-${f.name}`} type={f.type} placeholder={f.placeholder} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? 'any' : undefined} autoComplete={f.name === 'full_name' ? 'name' : f.name === 'phone' ? 'tel' : f.name === 'email' ? 'email' : undefined} {...register(name)} aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? `${f.name}-error` : undefined} />}
        {fieldError && <span className="site-field-error" id={`${f.name}-error`} role="alert">{fieldError.message}</span>}</div>;
    })}</div>
    <div className="site-honeypot" aria-hidden="true"><label htmlFor="inquiry-website">Website</label><input id="inquiry-website" tabIndex={-1} autoComplete="off" {...register('honeypot')} /></div>
    {error && <p className="site-field-error" role="alert">{error}</p>}
    <div className="site-form-actions">{quote && step > 0 && <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => { setError(''); setStep(step-1); }}><ArrowLeft size={16} />{ui.back}</Button>}
    {quote && step < steps.length-1 ? <Button key="continue" type="button" onClick={async () => { if (await trigger(fields.filter(f => f.type !== 'file').map(f => f.name as Path<Values>))) setStep(step+1); }}>{ui.next}<ArrowRight size={16} /></Button> : <Button key="submit" type="submit" disabled={isSubmitting}>{isSubmitting ? <Loader2 className="animate-spin" size={16} /> : <ArrowRight size={16} />}{quote ? ui.submit_quote : section.content.form?.submit_label}</Button>}</div>
  </form>;
}
export function ContactSplit({ section }: { section: PublicSection }) {
  const { data: { site, header: { ui } } } = usePublishedSettings();
  return <section className="site-section" id={section.id}><div className="site-container site-contact-layout"><InquiryForm section={section} /><aside className="site-contact-offices">{site.offices.map(office => <div className="site-contact-office" key={office.id}><MapPin size={26} /><h3>{office.label}</h3><p>{office.address}</p><a href={`tel:${site.phone.replace(/\s/g,'')}`}><Phone size={16} />{site.phone}</a><a href={`mailto:${site.email}`}><Mail size={16} />{site.email}</a><a className="site-text-link" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(office.address)}`}>{ui.open_map}<ArrowRight size={16} /></a></div>)}</aside></div></section>;
}
export function QuoteForm({ section }: { section: PublicSection }) {
 const {data:{site}} = usePublishedSettings();
 const {data:home} = usePublishedPage('/');
 const photo = home.sections.find(s => s.id === 'home-hero')?.content as unknown as {photo?: import('@/api/public-types').ImageField};
 return <section className="uhw-quote-page" id={section.id}><div className="uhw-container"><div className="uhw-quote-heading"><span className="uh-eyebrow">Let's build your solution</span><h1>{section.content.headline}</h1><p>{section.content.intro}</p></div><div className="uhw-quote-layout"><aside className="uhw-quote-aside"><Image image={photo?.photo} width={700} height={600} /><div><Droplets size={30}/><h2>Water treatment.<br/>Built around you.</h2><p>Source water. Required capacity. The right treatment scope.</p><a href={`tel:${site.phone.replace(/\s/g,'')}`}><Phone size={16}/>{site.phone}</a><a href={`mailto:${site.email}`}><Mail size={16}/>{site.email}</a></div></aside><div className="uhw-quote-tool"><InquiryForm section={section} quote /><p className="uhw-form-assurance"><ShieldCheck size={16}/>Technical consultation · Tailored equipment selection</p></div></div></div></section>;
}
