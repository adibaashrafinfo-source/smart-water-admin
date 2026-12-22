import { createFileRoute } from "@tanstack/react-router";
import { SettingsEditor } from "@/components/cms/SettingsEditor";

export const Route = createFileRoute("/admin/cms/header-footer")({
  head: () => ({ meta: [{ title: "Header & Footer \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Menus, links and contact details." }, { property: "og:title", content: "Header & Footer \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Menus, links and contact details." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() { return <SettingsEditor />; }
