import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { cmsPageOptions } from '@/hooks/useCms';
import { SectionRenderer } from '@/components/public/SectionRenderer';
export const Route=createFileRoute('/admin/cms/preview/$id')({loader:({context,params})=>context.queryClient.ensureQueryData(cmsPageOptions(params.id)),head:()=>({meta:[{title:'Draft preview | Smart Water & Technologies'},{name:'description',content:'Private draft preview for Smart Water & Technologies website editors.'},{property:'og:title',content:'Draft preview | Smart Water & Technologies'},{property:'og:description',content:'Private draft preview for Smart Water & Technologies website editors.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'},{name:'robots',content:'noindex'}]}),component:Preview});
function Preview(){const {data}=useSuspenseQuery(cmsPageOptions(Route.useParams().id));return <div className="public-site"><SectionRenderer sections={data.draft.sections}/></div>;}
