import { createFileRoute } from "@tanstack/react-router";
import { SeoOverview } from "@/components/cms/SeoOverview";

export const Route = createFileRoute("/admin/cms/seo")({
  head: () => ({ meta: [{ title: "SEO \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Titles, descriptions and sitemap." }, { property: "og:title", content: "SEO \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Titles, descriptions and sitemap." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <SeoOverview/>;
}
