// Project commission rules. The server and the browser demo use the same functions.
import { round2 } from "./money";

/** Commission for one person on one project: project value x percent. */
export function commissionAmount(base: number, percent: number): number {
  const b = Number.isFinite(base) && base > 0 ? base : 0;
  const p = Number.isFinite(percent) && percent > 0 ? percent : 0;
  return round2((b * p) / 100);
}

/** Percent must be more than 0 and at most 100. Returns an error text, or null when fine. */
export function percentError(percent: unknown): string | null {
  const p = Number(percent);
  if (!Number.isFinite(p) || p <= 0) return "Commission % must be more than 0.";
  if (p > 100) return "Commission % cannot be more than 100.";
  return null;
}

/** All commissions of a project together may not pass 100 %. */
export function totalPercentError(percents: number[]): string | null {
  const sum = percents.reduce((a, b) => a + b, 0);
  return sum > 100.0001 ? "The commissions of one project add up to more than 100%." : null;
}

/** A completed project's commission goes on the salary sheet of its completion month (or the next sheet made, if it was not paid then). */
export function payableInMonth(completedMonth: string, sheetMonth: string): boolean {
  return completedMonth <= sheetMonth;
}

export type CommissionState = "Waiting for project to finish" | "Ready for salary sheet" | `Paid in ${string}`;
export function commissionState(completed: boolean, paidMonth?: string): CommissionState {
  if (paidMonth) return `Paid in ${paidMonth}`;
  return completed ? "Ready for salary sheet" : "Waiting for project to finish";
}
