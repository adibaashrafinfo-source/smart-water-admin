// Pure CRM rules (Prompt 10). Phase 2 re-implements these server-side.

export const STAGES = ["New", "Contacted", "Site survey", "Quotation sent", "Negotiation", "Won", "Lost"] as const;
export type Stage = (typeof STAGES)[number];
export const OPEN_STAGES: Stage[] = ["New", "Contacted", "Site survey", "Quotation sent", "Negotiation"];
export const LOST_REASONS = ["Price", "Competitor", "Budget", "No response", "Other"] as const;
export const SOURCES = ["Website", "WhatsApp", "Phone", "Referral", "Facebook ads", "Exhibition", "Walk-in"] as const;
export const INTERESTS = ["Industrial RO plant", "ETP / STP", "Iron removal plant", "DM plant", "Swimming pool", "Membranes and spares"] as const;

const DAY = 86400000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const daysBetween = (from: Date, to: Date) => Math.round((startOfDay(to) - startOfDay(from)) / DAY);

export type Tone = "red" | "warn" | "ok" | "gray" | "teal" | "navy";

/** Card chip for the next follow-up date. Overdue is always red; today is red ("Call today"). */
export function followupChip(dueIso: string | undefined, now: Date, label?: string): { text: string; tone: Tone | undefined } {
  if (!dueIso) return { text: "No follow-up", tone: "gray" };
  const due = new Date(dueIso);
  const d = daysBetween(now, due);
  if (d < 0) return { text: "Overdue", tone: "red" };
  if (label) return { text: label, tone: d === 0 ? "red" : "warn" };
  if (d === 0) return { text: "Call today", tone: "red" };
  if (d === 1) return { text: "Tomorrow", tone: undefined };
  return { text: due.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }).replace(",", ""), tone: undefined };
}

/** Is a lead stage open (still in the pipeline)? */
export const isOpen = (stage?: string) => OPEN_STAGES.includes((stage ?? "New") as Stage);

/** Column totals for the kanban and the pipeline value KPI. */
export function pipeline(leads: { stage?: string | undefined; expected_value?: number | undefined }[]) {
  const cols = STAGES.map((s) => ({ stage: s, count: 0, value: 0 }));
  for (const l of leads) {
    const c = cols.find((x) => x.stage === (l.stage ?? "New"));
    if (c) { c.count++; c.value += l.expected_value ?? 0; }
  }
  const open = cols.filter((c) => OPEN_STAGES.includes(c.stage));
  return { columns: cols, open_count: open.reduce((a, c) => a + c.count, 0), open_value: open.reduce((a, c) => a + c.value, 0) };
}

/** Most common lost reason, or undefined. */
export function topReason(reasons: (string | undefined)[]) {
  const m = new Map<string, number>();
  for (const r of reasons) if (r) m.set(r, (m.get(r) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Moving to Lost needs a reason from the fixed list. */
export function validateMove(to: string, reason?: string): string | null {
  if (!STAGES.includes(to as Stage)) return "Unknown stage.";
  if (to === "Lost" && !LOST_REASONS.includes(reason as (typeof LOST_REASONS)[number])) return "Choose why the lead was lost.";
  return null;
}

/** Equipment replacement status: Due within 14 days (or past), Planned later, OK when nothing due. */
export function equipmentStatus(nextDueIso: string | undefined, now: Date): { label: "Due" | "Planned" | "OK" | "Overdue"; days?: number } {
  if (!nextDueIso) return { label: "OK" };
  const d = daysBetween(now, new Date(nextDueIso));
  if (d < 0) return { label: "Overdue", days: d };
  if (d <= 14) return { label: "Due", days: d };
  return { label: "Planned", days: d };
}

/** Greeting by local hour: morning before 12, afternoon before 17, evening after. */
export const greeting = (hour: number) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

/** Auto owner: Chattogram leads go to the Chattogram rep, pool and spares to the Dhaka exec, everything else to the manager. */
export function autoOwner(branch: string | undefined, interest: string | undefined, team: { id: string; branch_id?: string | undefined; roles: string[] }[]) {
  const reps = team.filter((u) => u.roles.includes("sales_executive"));
  const byBranch = reps.find((u) => u.branch_id === branch);
  if (byBranch) return byBranch.id;
  const mgr = team.find((u) => u.roles.includes("sales_manager"));
  if (interest && /pool|spares/i.test(interest) && reps[0]) return reps[0].id;
  return mgr?.id ?? reps[0]?.id;
}

/** Reminder window: consumables and AMC renewals within this many days get a task. */
export const REMINDER_WINDOW_DAYS = 30;
export function needsReminder(dueIso: string | undefined, now: Date) {
  if (!dueIso) return false;
  const d = daysBetween(now, new Date(dueIso));
  return d <= REMINDER_WINDOW_DAYS;
}

/** Percent share, rounded, of each source. */
export function shares(rows: { name: string; count: number }[]) {
  const total = rows.reduce((a, r) => a + r.count, 0) || 1;
  return rows.map((r) => ({ ...r, pct: Math.round((r.count / total) * 100) }));
}

/** Short BDT for cards: 18 L, 1.2 Cr. */
export function lakhCr(n: number) {
  if (n >= 1e7) return `${(n / 1e7).toFixed(n >= 1e8 ? 1 : 2).replace(/\.?0+$/, "")} Cr`;
  if (n >= 1e5) return `${(n / 1e5).toFixed(1).replace(/\.0$/, "")} L`;
  return n.toLocaleString("en-IN");
}
