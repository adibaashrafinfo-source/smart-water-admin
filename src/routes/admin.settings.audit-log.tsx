import { createFileRoute } from "@tanstack/react-router";
import { ActivityLogPage } from "@/components/admin/SettingsPages";

export const Route = createFileRoute("/admin/settings/audit-log")({
  head: () => ({ meta: [{ title: "Activity Log \u00b7 Settings \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Settings: Who changed what, and when." }, { property: "og:title", content: "Activity Log \u00b7 Settings \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Settings: Who changed what, and when." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <ActivityLogPage />;
}
