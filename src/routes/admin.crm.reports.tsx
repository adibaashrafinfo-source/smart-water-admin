import { createFileRoute } from "@tanstack/react-router";
import { CrmReportsPage } from "@/components/crm/CrmReportsPage";

export const Route = createFileRoute("/admin/crm/reports")({
  head: () => ({ meta: [{ title: "Reports \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Conversion, revenue mix and team performance." }, { property: "og:title", content: "Reports \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Conversion, revenue mix and team performance." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <CrmReportsPage />;
}
