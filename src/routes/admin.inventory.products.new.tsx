import { createFileRoute } from "@tanstack/react-router";
import { ProductForm } from "@/components/inventory/ProductForm";

export const Route = createFileRoute("/admin/inventory/products/new")({
  head: () => ({ meta: [{ title: "New product \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Add a product with prices and units." }, { property: "og:title", content: "New product \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Add a product with prices and units." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <ProductForm />;
}
