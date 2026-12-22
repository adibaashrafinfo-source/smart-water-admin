import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions } from '@/hooks/usePublishedPage';
import { PublishedContent } from '@/components/public/PublishedContent';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/projects')({
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedPageOptions('/projects')),
  head: ({ loaderData }) => publicHead(loaderData, 'Projects'),
  component: Page,
});
function Page() { return <PublishedContent slug="/projects" />; }
