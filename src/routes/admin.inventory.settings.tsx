import { createFileRoute } from "@tanstack/react-router";
import { InvSettingsPage } from "@/components/inventory/InvSettingsPage";

export const Route = createFileRoute("/admin/inventory/settings")({
  head: () => ({ meta: [{ title: "Inventory Settings \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Warehouses, VAT and numbering." }, { property: "og:title", content: "Inventory Settings \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Warehouses, VAT and numbering." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <InvSettingsPage />;
}
