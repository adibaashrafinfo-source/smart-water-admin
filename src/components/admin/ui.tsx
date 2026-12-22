import type { ReactNode } from "react";
import { Inbox, Check } from "lucide-react";
import { formatBDT } from "@/lib/rules/money";
import { Skeleton } from "@/components/ui/skeleton";

export { Skeleton };

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="ph">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="acts row">{actions}</div>}
    </div>
  );
}

export type Tone = "red" | "teal" | "ok" | "warn" | "navy" | "gray";

export function StatusPill({ tone = "gray", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`b b-${tone}`}>{children}</span>;
}

export function KpiCard({ label, value, hint, icon, tone = "navy", danger }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode; tone?: Exclude<Tone, "gray">; danger?: boolean }) {
  return (
    <div className="card kpi">
      <div className="l">
        {label}
        {icon && <span className={`ico t-${tone}`}>{icon}</span>}
      </div>
      <div className="v" style={danger ? { color: "var(--red-d)" } : undefined}>
        {value}
      </div>
      {hint && <div className="d">{hint}</div>}
    </div>
  );
}

export function MoneyText({ value, decimals, className }: { value: number | null | undefined; decimals?: number; className?: string }) {
  if (value === null || value === undefined) return <span className={className}>—</span>;
  return <span className={`num ${className ?? ""}`}>{formatBDT(value, decimals)}</span>;
}

export function EmptyState({ title, body, icon, action }: { title: string; body?: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="ei">{icon ?? <Inbox className="i" />}</div>
      <b>{title}</b>
      {body && <p className="muted">{body}</p>}
      {action}
    </div>
  );
}

export function BenefitPanel({ title, items }: { title: string; items: Array<{ t: string; d: string }> }) {
  return (
    <section className="benefit">
      <div className="eyebrow">What this screen gives your business</div>
      <h2>{title}</h2>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((b) => (
          <div key={b.t} className="flex gap-3">
            <span className="grid h-7 w-7 flex-none place-items-center rounded-full border border-primary-foreground/40">
              <Check className="h-4 w-4" />
            </span>
            <div>
              <b className="block">{b.t}</b>
              <span className="text-sm opacity-90">{b.d}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
