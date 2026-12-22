import { createFileRoute } from "@tanstack/react-router";
import { QuotationBuilder } from "@/components/crm/QuotationBuilder";

export const Route = createFileRoute("/admin/crm/quotations/$id")({
  head: () => ({ meta: [{ title: "Quotation \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Line items, brand options, discount approval and totals." }, { property: "og:title", content: "Quotation \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Line items, brand options, discount approval and totals." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return <QuotationBuilder id={id} key={id} />;
}
