import { createFileRoute } from "@tanstack/react-router";
import { ServicePage } from "@/components/crm/ServicePage";

export const Route = createFileRoute("/admin/crm/service")({
  head: () => ({ meta: [{ title: "Service & AMC \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Consumable reminders, AMC renewals and tickets." }, { property: "og:title", content: "Service & AMC \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Consumable reminders, AMC renewals and tickets." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <ServicePage />;
}
