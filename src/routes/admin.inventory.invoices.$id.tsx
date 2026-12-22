import { createFileRoute } from "@tanstack/react-router";
import { InvoicePage } from "@/components/inventory/InvoicePage";

export const Route = createFileRoute("/admin/inventory/invoices/$id")({
  head: () => ({ meta: [{ title: "Invoice \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Printable invoice, payments and sharing." }, { property: "og:title", content: "Invoice \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Printable invoice, payments and sharing." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return <InvoicePage key={id} id={id} />;
}
