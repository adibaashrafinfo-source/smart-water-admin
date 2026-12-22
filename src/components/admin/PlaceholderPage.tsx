import { Hammer } from "lucide-react";
import { PageHeader, EmptyState } from "./ui";

export function PlaceholderPage({ module, eyebrow, title, description }: { module: string; eyebrow: string; title: string; description: string }) {
  return (
    <div className="page-wrap">
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <div className="card">
        <EmptyState icon={<Hammer className="i" />} title={`${title} is coming next`} body={`This ${module} screen is built in a later step. Navigation and access already work.`} />
      </div>
    </div>
  );
}
