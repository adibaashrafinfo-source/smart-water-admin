import { createFileRoute } from "@tanstack/react-router";
import { PublicQuote } from "@/components/crm/PublicQuote";

export const Route = createFileRoute("/q/$token")({
  ssr: false,
  head: () => ({ meta: [{ title: "Your quotation \u00b7 Smart Water & Technologies" }, { name: "description", content: "View and accept your Smart Water & Technologies quotation." }, { property: "og:title", content: "Your quotation \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "View and accept your Smart Water & Technologies quotation." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: Page,
});

function Page() {
  const { token } = Route.useParams();
  return <PublicQuote token={token} />;
}
