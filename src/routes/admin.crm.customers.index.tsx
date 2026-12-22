import { createFileRoute } from "@tanstack/react-router";
import { CustomersPage } from "@/components/crm/CustomersPage";

export const Route = createFileRoute("/admin/crm/customers/")({
  head: () => ({ meta: [{ title: "Customers \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Companies, contacts and their history." }, { property: "og:title", content: "Customers \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Companies, contacts and their history." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <CustomersPage />;
}
