import { createFileRoute } from "@tanstack/react-router";
import { PageEditor } from "@/components/cms/PageEditor";

import { cmsPageOptions } from "@/hooks/useCms";

export const Route = createFileRoute("/admin/cms/pages/$id")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(cmsPageOptions(params.id)),
  head: () => ({ meta: [{ title: "Page editor \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Sections, content and preview." }, { property: "og:title", content: "Page editor \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Sections, content and preview." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() { return <PageEditor id={Route.useParams().id} />; }
