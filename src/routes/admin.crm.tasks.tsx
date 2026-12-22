import { createFileRoute } from "@tanstack/react-router";
import { TasksPage } from "@/components/crm/TasksPage";

export const Route = createFileRoute("/admin/crm/tasks")({
  head: () => ({ meta: [{ title: "Tasks \u00b7 CRM \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CRM: Week plan, overdue follow-ups and call log." }, { property: "og:title", content: "Tasks \u00b7 CRM \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CRM: Week plan, overdue follow-ups and call log." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <TasksPage />;
}
