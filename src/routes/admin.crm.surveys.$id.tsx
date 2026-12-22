import { createFileRoute } from "@tanstack/react-router";
import { SurveyPage } from "@/components/crm/SurveyPage";

export const Route = createFileRoute("/admin/crm/surveys/$id")({
  head: () => ({ meta: [{ title: "Site survey \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Water quality, requirement and site photos." }, { property: "og:title", content: "Site survey \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Water quality, requirement and site photos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return <SurveyPage id={id} key={id} />;
}
