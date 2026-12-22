import { api } from "@/api";
import { createFileRoute } from "@tanstack/react-router";
import { ProductsEditor } from "@/components/cms/CollectionEditor";

export const Route = createFileRoute("/admin/cms/products")({
  head: () => ({ meta: [{ title: "Products & Services \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Website catalogue." }, { property: "og:title", content: "Products & Services \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Website catalogue." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  loader: async ({context}) => {await context.queryClient.ensureQueryData({queryKey:["cms","collection","cms_catalog_categories"],queryFn:()=>api.collections.list({collection:"cms_catalog_categories"})});},
  component: Page,
});

function Page() {
  return <ProductsEditor/>;
}
