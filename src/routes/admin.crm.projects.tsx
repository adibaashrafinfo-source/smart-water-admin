import { createFileRoute } from "@tanstack/react-router";
import { ProjectsPage } from "@/components/crm/ProjectsPage";

export const Route = createFileRoute("/admin/crm/projects")({
  head: () => ({ meta: [{ title: "Projects \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Installation stages, payment milestones and materials." }, { property: "og:title", content: "Projects \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Installation stages, payment milestones and materials." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  validateSearch: (s: Record<string, unknown>): { id?: string | undefined } => ({ id: typeof s["id"] === "string" ? s["id"] : undefined }),
  component: Page,
});

function Page() {
  const { id } = Route.useSearch();
  return <ProjectsPage selected={id} />;
}
