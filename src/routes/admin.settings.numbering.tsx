import { createFileRoute } from "@tanstack/react-router";
import { NumberingPage } from "@/components/admin/SettingsPages";

export const Route = createFileRoute("/admin/settings/numbering")({
  head: () => ({ meta: [{ title: "Document Numbering \u00b7 Settings \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Settings: Invoice, quotation and PO number series." }, { property: "og:title", content: "Document Numbering \u00b7 Settings \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Settings: Invoice, quotation and PO number series." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <NumberingPage />;
}
