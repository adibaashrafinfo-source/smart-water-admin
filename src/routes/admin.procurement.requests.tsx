import { createFileRoute } from "@tanstack/react-router";
import { ProcRequests } from "@/components/procurement/ProcRequests";

export const Route = createFileRoute("/admin/procurement/requests")({
  head: () => ({ meta: [{ title: "Purchase requests · Procurement · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: ProcRequests,
});
