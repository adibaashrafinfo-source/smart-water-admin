import { createFileRoute } from "@tanstack/react-router";
import { SalesPage } from "@/components/inventory/SalesPage";

export const Route = createFileRoute("/admin/inventory/sales")({
  validateSearch: (s: Record<string, unknown>): { tab?: string | undefined } => ({ tab: typeof s["tab"] === "string" ? s["tab"] : undefined }),
  head: () => ({ meta: [{ title: "Sales & Returns \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Invoices, returns and challans." }, { property: "og:title", content: "Sales & Returns \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Invoices, returns and challans." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { tab } = Route.useSearch();
  return <SalesPage tab={tab} />;
}
