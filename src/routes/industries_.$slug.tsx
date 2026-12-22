import { createFileRoute, notFound } from '@tanstack/react-router';
import { ApiError } from '@/api';
import { industryOptions } from '@/hooks/useIndustries';
import { IndustryPage } from '@/components/public/IndustryPage';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/industries_/$slug')({
 ssr: false,
 loader: async ({context, params}) => {
  try { return await context.queryClient.ensureQueryData(industryOptions(params.slug)); }
  catch (error) { if (error instanceof ApiError && error.code === 'not_found') throw notFound(); throw error; }
 },
 head: ({loaderData}) => publicHead(loaderData ? {page:{id:loaderData.id,slug:`/industries/${loaderData.slug}`,title:loaderData.title},sections:[],seo:loaderData.seo} : undefined, 'Industry water treatment solutions'),
 component: () => <IndustryPage slug={Route.useParams().slug}/>,
});