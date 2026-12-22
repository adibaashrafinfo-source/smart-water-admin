import { createFileRoute } from "@tanstack/react-router";
import { MasterDataPage } from "@/components/admin/SettingsPages";

export const Route = createFileRoute("/admin/settings/company")({
  head: () => ({ meta: [{ title: "Company \u00b7 Settings \u00b7 Smart Water & Technologies" }, { name: "description", content: "Smart Water & Technologies Settings: Legal name, BIN, VAT and logo." }, { property: "og:title", content: "Company \u00b7 Settings \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "Smart Water & Technologies Settings: Legal name, BIN, VAT and logo." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  return <MasterDataPage />;
}
