import { createFileRoute } from "@tanstack/react-router";
import { MediaLibrary } from "@/components/cms/MediaLibrary";

export const Route = createFileRoute("/admin/cms/media")({
  head: () => ({ meta: [{ title: "Media Library \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Images and files." }, { property: "og:title", content: "Media Library \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Images and files." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() { return <MediaLibrary />; }
