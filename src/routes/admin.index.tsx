import { createFileRoute } from "@tanstack/react-router";
import { BusinessOverview } from "@/components/dashboard/BusinessOverview";

export const Route = createFileRoute("/admin/")({
  head: () => ({ meta: [{ title: "Business Overview \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Leads, quotations, tasks and revenue at a glance." }, { property: "og:title", content: "Business Overview \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Leads, quotations, tasks and revenue at a glance." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <BusinessOverview />;
}
