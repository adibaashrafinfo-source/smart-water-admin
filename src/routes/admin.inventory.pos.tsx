import { createFileRoute } from "@tanstack/react-router";
import { PosPage } from "@/components/inventory/PosPage";

export const Route = createFileRoute("/admin/inventory/pos")({
  head: () => ({ meta: [{ title: "POS Sale \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Inventory: Fast counter billing with split payments." }, { property: "og:title", content: "POS Sale \u00b7 Inventory \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Inventory: Fast counter billing with split payments." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: PosPage,
});
