import { createFileRoute } from "@tanstack/react-router";
import { PagesList } from "@/components/cms/PagesList";

import { cmsPagesOptions } from "@/hooks/useCms";

export const Route = createFileRoute("/admin/cms/pages/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(cmsPagesOptions),
  head: () => ({ meta: [{ title: "Pages \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Website pages, drafts and publishing." }, { property: "og:title", content: "Pages \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Website pages, drafts and publishing." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() { return <PagesList />; }
