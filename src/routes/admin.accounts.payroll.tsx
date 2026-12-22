import { createFileRoute } from "@tanstack/react-router";
import { PayrollPage } from "@/components/hr/PayrollPage";

export const Route = createFileRoute("/admin/accounts/payroll")({
  head: () => ({ meta: [{ title: "Salary sheet · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: PayrollPage,
});
