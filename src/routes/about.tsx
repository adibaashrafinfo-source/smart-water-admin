import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions } from '@/hooks/usePublishedPage';
import { PublishedContent } from '@/components/public/PublishedContent';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/about')({
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedPageOptions('/about')),
  head: ({ loaderData }) => publicHead(loaderData, 'About'),
  component: Page,
});
function Page() { return <PublishedContent slug="/about" />; }
