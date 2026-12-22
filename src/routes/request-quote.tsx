import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions } from '@/hooks/usePublishedPage';
import { PublishedContent } from '@/components/public/PublishedContent';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/request-quote')({
  validateSearch: (search: Record<string, unknown>): { item?: string | undefined; product_id?: string | undefined } => ({ item: typeof search['item'] === 'string' ? search['item'] : undefined, product_id: typeof search['product_id'] === 'string' ? search['product_id'] : undefined }),
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedPageOptions('/request-quote')),
  head: ({ loaderData }) => publicHead(loaderData, 'Request a Quote'),
  component: Page,
});
function Page() { return <PublishedContent slug="/request-quote" />; }
