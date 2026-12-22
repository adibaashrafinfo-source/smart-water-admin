import { createFileRoute } from "@tanstack/react-router";
import { DuesPage } from "@/components/inventory/DuesPage";

export const Route = createFileRoute("/admin/inventory/dues")({
  head: () => ({ meta: [{ title: "Customer dues · Inventory · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <DuesPage />;
}
