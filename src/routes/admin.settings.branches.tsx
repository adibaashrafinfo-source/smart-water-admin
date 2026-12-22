import { createFileRoute } from "@tanstack/react-router";
import { BranchesPage } from "@/components/admin/SettingsPages";

export const Route = createFileRoute("/admin/settings/branches")({
  head: () => ({ meta: [{ title: "Branches & Warehouses \u00b7 Settings \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Settings: Offices and stock locations." }, { property: "og:title", content: "Branches & Warehouses \u00b7 Settings \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Settings: Offices and stock locations." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <BranchesPage />;
}
