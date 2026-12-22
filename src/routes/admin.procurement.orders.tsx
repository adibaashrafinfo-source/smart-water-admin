import { createFileRoute } from "@tanstack/react-router";
import { PurchasesPage } from "@/components/inventory/PurchasesPage";

export const Route = createFileRoute("/admin/procurement/orders")({
  head: () => ({ meta: [{ title: "Purchase orders · Procurement · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <PurchasesPage />;
}
