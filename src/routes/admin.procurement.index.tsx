import { createFileRoute } from "@tanstack/react-router";
import { ProcOverview } from "@/components/procurement/ProcOverview";

export const Route = createFileRoute("/admin/procurement/")({
  head: () => ({ meta: [{ title: "Procurement · Procurement · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: ProcOverview,
});
