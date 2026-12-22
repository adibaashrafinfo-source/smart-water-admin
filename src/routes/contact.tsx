import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions } from '@/hooks/usePublishedPage';
import { PublishedContent } from '@/components/public/PublishedContent';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/contact')({
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedPageOptions('/contact')),
  head: ({ loaderData }) => publicHead(loaderData, 'Contact'),
  component: Page,
});
function Page() { return <PublishedContent slug="/contact" />; }
