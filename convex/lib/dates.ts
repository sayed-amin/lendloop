// Dates are calendar days (YYYY-MM-DD) in UTC. A neighbourhood app could use a
// configured local timezone instead; see README "Production changes".
import { MAX_LOAN_DAYS } from "./constants";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function todayUtc(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Returns an error message, or null when the range is valid. */
export function validateLoanRange(startDate: string, endDate: string, today: string): string | null {
  if (!isIsoDate(startDate) || !isIsoDate(endDate)) return "Dates must be valid YYYY-MM-DD dates.";
  if (startDate < today) return "The start date cannot be in the past.";
  if (endDate < startDate) return "The end date must be on or after the start date.";
  if (daysBetween(startDate, endDate) + 1 > MAX_LOAN_DAYS) {
    return `Loans can last at most ${MAX_LOAN_DAYS} days.`;
  }
  return null;
}

export function isOverdue(endDate: string, today: string): boolean {
  return endDate < today;
}
