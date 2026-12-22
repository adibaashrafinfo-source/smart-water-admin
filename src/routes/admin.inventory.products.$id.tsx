import { createFileRoute } from "@tanstack/react-router";
import { ProductForm } from "@/components/inventory/ProductForm";

export const Route = createFileRoute("/admin/inventory/products/$id")({
  head: () => ({ meta: [{ title: "Edit product \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Details, prices and stock." }, { property: "og:title", content: "Edit product \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Details, prices and stock." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return <ProductForm key={id} id={id} />;
}
