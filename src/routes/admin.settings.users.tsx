import { createFileRoute } from "@tanstack/react-router";
import { SettingsUsersPage } from "@/components/crm/SettingsUsersPage";

export const Route = createFileRoute("/admin/settings/users")({
  head: () => ({ meta: [{ title: "Users & roles \u00b7 Settings \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Settings: Users, permission matrix, master data, notifications and activity log." }, { property: "og:title", content: "Users & roles \u00b7 Settings \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Settings: Users, permission matrix, master data, notifications and activity log." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <SettingsUsersPage />;
}
