import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { PageHeader, StatusPill } from '@/components/admin/ui';
import { Button } from '@/components/ui/button';
const options=(id:string)=>({queryKey:['crm','website-lead',id],queryFn:()=>api.inquiries.lead({id})});
export const Route=createFileRoute('/admin/crm/leads_/$id')({
 head:()=>({meta:[{title:'Website Lead · Smart Water & Technologies CRM'},{name:'description',content:'Website inquiry lead and follow-up details for Smart Water & Technologies staff.'},{property:'og:title',content:'Website Lead · Smart Water & Technologies CRM'},{property:'og:description',content:'Website inquiry lead and follow-up details for Smart Water & Technologies staff.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'},{name:'robots',content:'noindex'}]}),
 loader:({context,params})=>context.queryClient.ensureQueryData(options(params.id)),
 component:LeadDetail,
});
function LeadDetail(){const {data:lead}=useSuspenseQuery(options(Route.useParams().id));return <><PageHeader eyebrow="02 · Leads" title={lead.company} actions={<Button variant="outline" asChild><Link to="/admin/cms/inquiries">Back to inquiries</Link></Button>}/><StatusPill tone="teal">{lead.stage}</StatusPill><dl className="cms-inquiry-details">{Object.entries(lead).filter(([k,v])=>!['id','is_demo'].includes(k) && v!==undefined).map(([key,value])=><div key={key}><dt>{key.replace(/_/g,' ')}</dt><dd>{String(value)}</dd></div>)}</dl></>;}