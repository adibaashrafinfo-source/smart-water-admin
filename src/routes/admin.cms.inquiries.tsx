import { createFileRoute } from "@tanstack/react-router";
import { InquiriesInbox } from "@/components/cms/InquiriesInbox";

export const Route = createFileRoute("/admin/cms/inquiries")({
  head: () => ({ meta: [{ title: "Website Inquiries \u00b7 CMS \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies CMS: Forms submitted on the website." }, { property: "og:title", content: "Website Inquiries \u00b7 CMS \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies CMS: Forms submitted on the website." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <InquiriesInbox/>;
}
