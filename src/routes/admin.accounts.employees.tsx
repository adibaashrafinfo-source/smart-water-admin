import { createFileRoute } from "@tanstack/react-router";
import { EmployeesPage } from "@/components/hr/EmployeesPage";

export const Route = createFileRoute("/admin/accounts/employees")({
  head: () => ({ meta: [{ title: "Employees · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: EmployeesPage,
});
