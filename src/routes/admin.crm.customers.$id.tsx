import { createFileRoute } from "@tanstack/react-router";
import { Customer360 } from "@/components/crm/Customer360";

export const Route = createFileRoute("/admin/crm/customers/$id")({
  head: () => ({ meta: [{ title: "Customer profile \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Contacts, equipment, quotations and activity." }, { property: "og:title", content: "Customer profile \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Contacts, equipment, quotations and activity." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <Customer360 id={Route.useParams().id} />;
}
