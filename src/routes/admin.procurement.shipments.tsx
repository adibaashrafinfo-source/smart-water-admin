import { createFileRoute } from "@tanstack/react-router";
import { ProcShipments } from "@/components/procurement/ProcShipments";

export const Route = createFileRoute("/admin/procurement/shipments")({
  head: () => ({ meta: [{ title: "Import shipments · Procurement · Smart Water & Technologies" }, { name: "robots", content: "noindex" }] }),
  component: ProcShipments,
});
