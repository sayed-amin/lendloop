import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

type EventKind = Doc<"automationEvents">["kind"];

/** Inserts an automation event once per idempotency key. Returns false for duplicates. */
export async function recordEvent(
  ctx: MutationCtx,
  event: { loanId: Id<"loans">; kind: EventKind; idempotencyKey: string; detail?: string },
): Promise<boolean> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", event.idempotencyKey))
    .unique();
  if (existing) return false;
  await ctx.db.insert("automationEvents", { ...event, at: Date.now() });
  return true;
}

export async function recentActivity(ctx: QueryCtx, loanId: Id<"loans">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(3);
  return events.map(({ kind, at, detail }) => ({ kind, at, detail }));
}
