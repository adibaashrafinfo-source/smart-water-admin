import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/components/inventory/ReportsPage";

export const Route = createFileRoute("/admin/inventory/reports")({
  head: () => ({ meta: [{ title: "Inventory Reports \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Sales, stock and profit." }, { property: "og:title", content: "Inventory Reports \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Sales, stock and profit." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <ReportsPage />;
}
