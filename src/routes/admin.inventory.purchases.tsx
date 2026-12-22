import { createFileRoute } from "@tanstack/react-router";
import { PurchasesPage } from "@/components/inventory/PurchasesPage";

export const Route = createFileRoute("/admin/inventory/purchases")({
  validateSearch: (s: Record<string, unknown>): { reorder?: string | undefined; qty?: number | undefined; supplier?: string | undefined } => ({ reorder: typeof s["reorder"] === "string" ? s["reorder"] : undefined, qty: Number(s["qty"]) > 0 ? Number(s["qty"]) : undefined, supplier: typeof s["supplier"] === "string" ? s["supplier"] : undefined }),
  head: () => ({ meta: [{ title: "Purchases \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Orders, goods received and landed cost." }, { property: "og:title", content: "Purchases \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Orders, goods received and landed cost." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const s = Route.useSearch();
  return <PurchasesPage key={s.reorder ?? "none"} prefill={s.reorder ? { product_id: s.reorder, qty: s.qty ?? 1, supplier_id: s.supplier } : undefined} />;
}
