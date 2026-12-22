import { createFileRoute } from "@tanstack/react-router";
import { CashbookPage } from "@/components/accounts/AccountsPages";

export const Route = createFileRoute("/admin/accounts/cashbook")({
  head: () => ({ meta: [{ title: "Money in and out · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: CashbookPage,
});
