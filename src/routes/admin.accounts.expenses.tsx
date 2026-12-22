import { createFileRoute } from "@tanstack/react-router";
import { ExpensesPage } from "@/components/accounts/AccountsPages";

export const Route = createFileRoute("/admin/accounts/expenses")({
  head: () => ({ meta: [{ title: "Expenses · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: ExpensesPage,
});
