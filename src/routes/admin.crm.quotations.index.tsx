import { createFileRoute } from "@tanstack/react-router";
import { QuotationsList } from "@/components/crm/QuotationsList";

export const Route = createFileRoute("/admin/crm/quotations/")({
  head: () => ({ meta: [{ title: "Quotations \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Quotations with versions, status and opens." }, { property: "og:title", content: "Quotations \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Quotations with versions, status and opens." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <QuotationsList />;
}
