import { useState, type ReactNode } from "react";
import { formatLakh } from "@/lib/rules/money";

export const bdt = (n: number) => `BDT ${formatLakh(n)}`;
export const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export interface Range { from: string; to: string }
type Preset = "month" | "last" | "year" | "30" | "custom";

export function presetRange(p: Exclude<Preset, "custom">): Range {
  const now = new Date();
  if (p === "month") return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
  if (p === "last") return { from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: iso(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (p === "year") return { from: iso(new Date(now.getFullYear(), 0, 1)), to: iso(now) };
  return { from: iso(new Date(now.getTime() - 29 * 86400000)), to: iso(now) };
}

/** "This month / Last month / ..." buttons plus two dates, in plain words. */
export function RangeBar({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const [preset, setPreset] = useState<Preset>("month");
  const choose = (p: Exclude<Preset, "custom">) => { setPreset(p); onChange(presetRange(p)); };
  const chip = (p: Preset, label: string) => <button key={p} type="button" className={`btn${preset === p ? " pri" : ""}`} onClick={() => (p === "custom" ? setPreset("custom") : choose(p))}>{label}</button>;
  return (
    <div className="row no-print" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", margin: "6px 0 16px" }}>
      {chip("month", "This month")}{chip("last", "Last month")}{chip("30", "Last 30 days")}{chip("year", "This year")}{chip("custom", "Pick dates")}
      <input className="in" type="date" aria-label="From date" value={value.from} onChange={(e) => { setPreset("custom"); onChange({ ...value, from: e.target.value }); }} style={{ width: 150 }} />
      <span className="muted">to</span>
      <input className="in" type="date" aria-label="To date" value={value.to} onChange={(e) => { setPreset("custom"); onChange({ ...value, to: e.target.value }); }} style={{ width: 150 }} />
    </div>
  );
}

export function Header({ eyebrow, title, text, children }: { eyebrow: string; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="ph">
      <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{text}</p></div>
      {children && <div className="acts no-print">{children}</div>}
    </div>
  );
}

export function downloadCsv(name: string, columns: string[], rows: Array<Array<string | number>>) {
  const cell = (v: string | number) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = "﻿" + [columns, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export function Loading() { return <p className="muted" style={{ padding: 24 }}>Loading…</p>; }
export function Failed({ error }: { error: unknown }) { return <div className="card"><p>{error instanceof Error ? error.message : "Could not load."}</p></div>; }
