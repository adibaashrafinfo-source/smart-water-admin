import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/components/inventory/DashboardPage";

export const Route = createFileRoute("/admin/inventory/")({
  head: () => ({ meta: [{ title: "Inventory Dashboard \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Sales, stock value and alerts." }, { property: "og:title", content: "Inventory Dashboard \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Sales, stock value and alerts." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <DashboardPage />;
}
