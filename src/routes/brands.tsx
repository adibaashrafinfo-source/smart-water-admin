import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions } from '@/hooks/usePublishedPage';
import { PublishedContent } from '@/components/public/PublishedContent';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/brands')({
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedPageOptions('/brands')),
  head: ({ loaderData }) => publicHead(loaderData, 'Brands'),
  component: Page,
});
function Page() { return <PublishedContent slug="/brands" />; }
