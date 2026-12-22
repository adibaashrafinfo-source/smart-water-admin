import { createFileRoute } from "@tanstack/react-router";
import { AccountsOverview } from "@/components/accounts/AccountsPages";

export const Route = createFileRoute("/admin/accounts/")({
  head: () => ({ meta: [{ title: "Accounts · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: AccountsOverview,
});
