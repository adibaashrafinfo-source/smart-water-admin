import { createFileRoute } from "@tanstack/react-router";
import { ProductsPage } from "@/components/inventory/ProductsPage";

export const Route = createFileRoute("/admin/inventory/products/")({
  head: () => ({ meta: [{ title: "Products \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Catalogue, prices and stock." }, { property: "og:title", content: "Products \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Catalogue, prices and stock." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <ProductsPage />;
}
