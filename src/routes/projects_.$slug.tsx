import { createFileRoute, notFound } from '@tanstack/react-router';
import { projectOptions } from '@/hooks/useCatalog';
import { ProjectPage } from '@/components/public/CatalogPages';
import { publicHead } from '@/lib/public-page';
import { ApiError } from '@/api';
export const Route = createFileRoute('/projects_/$slug')({
  ssr: false,
  loader: async ({ context, params }) => { try { return await context.queryClient.ensureQueryData(projectOptions(params.slug)); } catch(e) { if (e instanceof ApiError && e.code === 'not_found') throw notFound(); throw e; } },
  head: ({ loaderData }) => publicHead(loaderData ? { page: { id: loaderData.id, slug: `/projects/${loaderData.slug}`, title: loaderData.title }, sections: [], seo: loaderData.seo } : undefined, 'Project details'),
  component: () => <ProjectPage slug={Route.useParams().slug} />,
});
