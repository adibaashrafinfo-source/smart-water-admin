import { createFileRoute, notFound } from '@tanstack/react-router';
import { itemOptions } from '@/hooks/useCatalog';
import { ItemPage } from '@/components/public/CatalogPages';
import { publicHead } from '@/lib/public-page';
import { ApiError } from '@/api';
export const Route = createFileRoute('/products_/$category/$item')({
  ssr: false,
  loader: async ({ context, params }) => { try { return await context.queryClient.ensureQueryData(itemOptions(params.category, params.item)); } catch (e) { if (e instanceof ApiError && e.code === 'not_found') throw notFound(); throw e; } },
  head: ({ loaderData }) => publicHead(loaderData ? { page: { id: loaderData.id, slug: `/products/${loaderData.category_slug}/${loaderData.slug}`, title: loaderData.title }, sections: [], seo: loaderData.seo } : undefined, 'Product details'),
  component: () => { const p = Route.useParams(); return <ItemPage category={p.category} slug={p.item} />; },
});
