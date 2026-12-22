import { createFileRoute } from "@tanstack/react-router";
import { ProcSuppliers } from "@/components/procurement/ProcSuppliers";

export const Route = createFileRoute("/admin/procurement/suppliers")({
  head: () => ({ meta: [{ title: "Suppliers · Procurement · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: ProcSuppliers,
});
