import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api";
import { InvoicePaper, toPdf } from "@/components/inventory/InvoicePage";
import { downloadInvoicePdf } from "@/components/inventory/invoicePdf";

export const Route = createFileRoute("/i/$token")({
  ssr: false,
  head: () => ({ meta: [{ title: "Your invoice \u00b7 Smart Water & Technologies" }, { name: "description", content: "View and download your Smart Water & Technologies invoice." }, { property: "og:title", content: "Your invoice \u00b7 Smart Water & Technologies" }, { property: "og:description", content: "View and download your Smart Water & Technologies invoice." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: Page,
});

const OPTS = { size: "a4" as const, showVat: true, showLogo: true, showTerms: true, skuOnly: false };

function Page() {
  const { token } = Route.useParams();
  const q = useQuery({ queryKey: ["public-invoice", token], queryFn: () => api.sales.publicView({ token }), retry: false });
  return (
    <main style={{ maxWidth: 900, margin: "0 auto", padding: "32px 16px", display: "flex", flexDirection: "column", gap: 16 }}>
      {q.isPending && <p className="muted">Loading invoice…</p>}
      {q.isError && <div className="card"><h2>Link not available</h2><p className="muted">This invoice link is invalid or has expired. Please ask Smart Water & Technologies for a new link.</p></div>}
      {q.data && <>
        <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn pri" type="button" onClick={() => downloadInvoicePdf(toPdf(q.data), OPTS)}>Download PDF</button></div>
        <InvoicePaper v={q.data} o={OPTS} />
      </>}
    </main>
  );
}
