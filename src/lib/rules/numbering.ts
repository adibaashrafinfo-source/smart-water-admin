export const DOC_KINDS = ["INV", "CN", "PO", "GRN", "TR", "SO", "DC", "QT"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export function formatDocNumber(kind: DocKind, year: number, seq: number) {
  return `${kind}-${year}-${String(seq).padStart(4, "0")}`;
}

/**
 * Gapless numbering. Returns the next number and the updated counters (pure, no mutation).
 * Counters are per kind and per year, so each year restarts at 0001.
 */
export function nextDocNumber(kind: DocKind, counters: Record<string, number>, date: Date = new Date()) {
  const year = date.getFullYear();
  const key = `${kind}-${year}`;
  const seq = (counters[key] ?? 0) + 1;
  return { number: formatDocNumber(kind, year, seq), counters: { ...counters, [key]: seq } };
}

export const DOC_LABELS: Record<DocKind, string> = { INV: "Sales invoice", CN: "Credit note", PO: "Purchase order", GRN: "Goods received", TR: "Stock transfer", SO: "Sales order", DC: "Delivery challan", QT: "Quotation" };

/** A series may only move forward: the next number must be a whole number above the last one used. */
export function nextNumberError(lastUsed: number, next: number): string | null {
  if (!Number.isInteger(next) || next < 1) return "Next number must be a whole number above 0.";
  if (next <= lastUsed) return `Number ${lastUsed} is already used; choose ${lastUsed + 1} or higher.`;
  return null;
}

/** One row per document kind for the given year, plus any other stored counters. */
export function seriesRows(counters: Record<string, number>, year: number) {
  const keys = [...DOC_KINDS.map((k) => `${k}-${year}`), ...Object.keys(counters).filter((k) => !DOC_KINDS.some((d) => k === `${d}-${year}`))];
  return keys.map((key) => {
    const kind = key.split("-")[0] as DocKind;
    const last = counters[key] ?? 0;
    const yearly = /-\d{4}$/.test(key);
    return { key, label: DOC_LABELS[kind] ?? key, last, next: last + 1, example: yearly ? `${key}-${String(last + 1).padStart(4, "0")}` : `${key}-${String(last + 1).padStart(4, "0")}` };
  });
}
