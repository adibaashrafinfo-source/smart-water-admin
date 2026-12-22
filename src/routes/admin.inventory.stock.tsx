import { createFileRoute } from "@tanstack/react-router";
import { StockPage } from "@/components/inventory/StockPage";

export const Route = createFileRoute("/admin/inventory/stock")({
  head: () => ({ meta: [{ title: "Stock & Warehouses \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Levels, transfers and adjustments." }, { property: "og:title", content: "Stock & Warehouses \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Levels, transfers and adjustments." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <StockPage />;
}
