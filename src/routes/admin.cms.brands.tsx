import { api } from "@/api";
import { createFileRoute } from "@tanstack/react-router";
import { CollectionEditor } from "@/components/cms/CollectionEditor";

export const Route = createFileRoute("/admin/cms/brands")({
  head: () => ({ meta: [{ title: "Brands \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Partner brands." }, { property: "og:title", content: "Brands \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Partner brands." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  loader: async ({context}) => {await context.queryClient.ensureQueryData({queryKey:["cms","collection","cms_catalog_categories"],queryFn:()=>api.collections.list({collection:"cms_catalog_categories"})});},
  component: Page,
});

function Page() {
  return <CollectionEditor collection="cms_brands" title="Brands"/>;
}
