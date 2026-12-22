import { createFileRoute } from "@tanstack/react-router";
import { LeadsPage } from "@/components/crm/LeadsPage";

export const Route = createFileRoute("/admin/crm/leads")({
  head: () => ({ meta: [{ title: "Leads & Inquiries \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Every inquiry from website, WhatsApp and referrals." }, { property: "og:title", content: "Leads & Inquiries \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Every inquiry from website, WhatsApp and referrals." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>): { lead?: string | undefined } => ({ lead: typeof s["lead"] === "string" ? s["lead"] : undefined }),
  component: Page,
});

function Page() {
  const { lead } = Route.useSearch();
  return <LeadsPage openId={lead} />;
}
