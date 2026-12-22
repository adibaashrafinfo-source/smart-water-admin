import { createFileRoute } from "@tanstack/react-router";
import { SalesProfitReport } from "@/components/accounts/AccountsPages";

export const Route = createFileRoute("/admin/accounts/sales")({
  head: () => ({ meta: [{ title: "Sales and profit · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: SalesProfitReport,
});
