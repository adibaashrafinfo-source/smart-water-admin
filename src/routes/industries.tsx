import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions } from '@/hooks/usePublishedPage';
import { PublishedContent } from '@/components/public/PublishedContent';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/industries')({
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedPageOptions('/industries')),
  head: ({ loaderData }) => publicHead(loaderData, 'Industries'),
  component: Page,
});
function Page() { return <PublishedContent slug="/industries" />; }
