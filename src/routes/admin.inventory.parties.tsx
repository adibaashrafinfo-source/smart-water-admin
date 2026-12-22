import { createFileRoute } from "@tanstack/react-router";
import { PartiesPage } from "@/components/inventory/PartiesPage";

export const Route = createFileRoute("/admin/inventory/parties")({
  head: () => ({ meta: [{ title: "Customers & Suppliers \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Balances and payments." }, { property: "og:title", content: "Customers & Suppliers \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Balances and payments." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <PartiesPage />;
}
