import { createFileRoute,notFound } from '@tanstack/react-router';
import { api,ApiError } from '@/api';
import { publishedPageOptions,usePublishedPage } from '@/hooks/usePublishedPage';
import { SectionRenderer } from '@/components/public/SectionRenderer';
import { publicHead } from '@/lib/public-page';
export const Route=createFileRoute('/$')({ssr:false,loader:async({context,params})=>{const slug=`/${params._splat ?? ''}`;try{return await context.queryClient.ensureQueryData(publishedPageOptions(slug));}catch(e){if(e instanceof ApiError && e.code==='page_not_found')throw notFound();throw e;}},head:({loaderData})=>publicHead(loaderData,'Website page'),component:Page});
function Page(){const params=Route.useParams();const {data}=usePublishedPage(`/${params._splat ?? ''}`);return <SectionRenderer sections={data.sections}/>;}
