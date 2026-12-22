import { createFileRoute } from "@tanstack/react-router";
import { ProcReceiving } from "@/components/procurement/ProcReceiving";

export const Route = createFileRoute("/admin/procurement/receiving")({
  head: () => ({ meta: [{ title: "Goods receiving · Procurement · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: ProcReceiving,
});
