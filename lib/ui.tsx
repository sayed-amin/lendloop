import { ConvexError } from "convex/values";
import type { ReactNode } from "react";
import { CATEGORY_LABELS, type Category, type LoanStatus } from "@/convex/lib/constants";

export const btn =
  "inline-flex items-center justify-center rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-50";
export const btnPrimary =
  "inline-flex items-center justify-center rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50";
export const btnDanger =
  "inline-flex items-center justify-center rounded-md border border-red-200 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50";
export const input = "w-full rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm";
export const card = "rounded-lg border border-stone-200 bg-white p-4";

export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) return String(error.data);
  return "Something went wrong. Please try again.";
}

export function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category];
}

export function formatRange(startDate: string, endDate: string): string {
  const fmt = (d: string) =>
    new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  return startDate === endDate ? fmt(startDate) : `${fmt(startDate)} – ${fmt(endDate)}`;
}

export function timeAgo(ms: number): string {
  const minutes = Math.round((Date.now() - ms) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function Badge({ children, tone = "stone" }: { children: ReactNode; tone?: "stone" | "green" | "amber" | "red" | "blue" }) {
  const tones = {
    stone: "bg-stone-100 text-stone-700",
    green: "bg-emerald-50 text-emerald-800",
    amber: "bg-amber-50 text-amber-800",
    red: "bg-red-50 text-red-700",
    blue: "bg-sky-50 text-sky-800",
  };
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

const STATUS: Record<LoanStatus, { label: string; tone: "stone" | "green" | "amber" | "red" | "blue" }> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "On loan", tone: "blue" },
  declined: { label: "Declined", tone: "stone" },
  cancelled: { label: "Cancelled", tone: "stone" },
  returned: { label: "Returned", tone: "green" },
};

export function StatusBadge({ status, overdue }: { status: LoanStatus; overdue?: boolean }) {
  return (
    <span className="inline-flex gap-1">
      <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>
      {overdue && <Badge tone="red">Overdue</Badge>}
    </span>
  );
}

export function TrustedBadge() {
  return <Badge tone="green">Trusted Lender</Badge>;
}

const ACTIVITY: Record<string, string> = {
  notification_sent: "Notification sent",
  notification_failed: "Notification failed",
  reminder_sent: "Reminder sent",
  reminder_failed: "Reminder failed",
};

/** Bonus requirement: recent automation activity on each loan. */
export function ActivityLine({ activity }: { activity: { kind: string; at: number }[] }) {
  const latest = activity[0];
  if (!latest) return null;
  return (
    <p className="text-xs text-stone-500">
      {ACTIVITY[latest.kind] ?? latest.kind} {timeAgo(latest.at)}
    </p>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="text-sm text-red-700">{children}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">{children}</p>;
}
