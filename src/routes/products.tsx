import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions } from '@/hooks/usePublishedPage';
import { PublishedContent } from '@/components/public/PublishedContent';
import { categoriesOptions } from '@/hooks/useCatalog';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/products')({
  loader: async ({ context }) => { const [page] = await Promise.all([context.queryClient.ensureQueryData(publishedPageOptions('/products')), context.queryClient.ensureQueryData(categoriesOptions)]); return page; },
  head: ({ loaderData }) => publicHead(loaderData, 'Products & Services'),
  component: Page,
});
function Page() { return <PublishedContent slug="/products" />; }
