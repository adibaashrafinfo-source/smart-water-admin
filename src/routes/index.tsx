import { createFileRoute } from '@tanstack/react-router';
import { publishedPageOptions, publishedSettingsOptions, usePublishedPage } from '@/hooks/usePublishedPage';
import { SectionRenderer } from '@/components/public/SectionRenderer';
import { publicHead } from '@/lib/public-page';

export const Route = createFileRoute('/')({
  loader: async ({ context }) => {
    const [page] = await Promise.all([context.queryClient.ensureQueryData(publishedPageOptions('/')), context.queryClient.ensureQueryData(publishedSettingsOptions)]);
    return page;
  },
  head: ({ loaderData }) => publicHead(loaderData, 'Water Treatment Solutions in Bangladesh'),
  component: Index,
});
function Index() { const { data } = usePublishedPage('/'); return <SectionRenderer sections={data.sections} />; }
