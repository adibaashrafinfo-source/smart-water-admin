import { createFileRoute } from "@tanstack/react-router";
import { RolesSettingsPage } from "@/components/admin/SettingsPages";

export const Route = createFileRoute("/admin/settings/roles")({
  head: () => ({ meta: [{ title: "Roles & Permissions \u00b7 Settings \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Settings: What each role can see and do." }, { property: "og:title", content: "Roles & Permissions \u00b7 Settings \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Settings: What each role can see and do." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <RolesSettingsPage />;
}
