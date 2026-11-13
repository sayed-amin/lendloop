// Shared between Convex functions and the Next.js UI. No Convex imports here.

export const CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const CONDITIONS = ["new", "good", "fair", "worn"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const LOAN_STATUSES = [
  "pending", // requested, waiting for the owner
  "approved", // owner approved: the tool is on loan
  "declined",
  "cancelled", // withdrawn by the borrower, or listing removed
  "returned",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

// Events that trigger a notification. Each happens at most once per loan,
// so `${loanId}:${event}` is a natural idempotency key.
export const NOTIFICATION_EVENTS = [
  "request_created",
  "request_approved",
  "request_declined",
  "request_cancelled",
  "loan_returned",
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];

export const MAX_LOAN_DAYS = 30;
export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 500;

// Convex -> n8n delivery retries (after the first attempt).
export const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000, 60 * 60_000];
