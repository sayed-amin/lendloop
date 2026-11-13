import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { firstName } from "./lib/auth";
import { daysBetween, isIsoDate } from "./lib/dates";
import { recordEvent } from "./lib/events";

// Internal functions behind the signed HTTP endpoints in http.ts. Not callable from clients.

/** Loans on loan past their end date, with only the fields a reminder needs. */
export const overdueLoans = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(500);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, borrower] = await Promise.all([ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId)]);
        return {
          loanId: loan._id,
          toolName: tool?.name ?? "a tool",
          borrower: { firstName: firstName(borrower?.name), email: borrower?.email ?? null },
          endDate: loan.endDate,
          daysOverdue: daysBetween(loan.endDate, today),
          remindedToday: loan.lastReminderDate === today,
        };
      }),
    );
  },
});

/**
 * Write-back from the overdue workflow. Idempotent: the key is derived here from
 * (loan, date, outcome), so an n8n retry or re-run records the reminder only once.
 */
export const recordReminder = internalMutation({
  args: {
    loanId: v.string(),
    reminderDate: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.string(),
  },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    const loan = loanId ? await ctx.db.get(loanId) : null;
    if (!loanId || !loan) return { ok: false as const, error: "unknown loan" };
    if (!isIsoDate(args.reminderDate)) return { ok: false as const, error: "invalid reminderDate" };
    if (!/^[a-z0-9-]{1,32}$/.test(args.channel)) return { ok: false as const, error: "invalid channel" };

    const inserted = await recordEvent(ctx, {
      loanId,
      kind: args.status === "sent" ? "reminder_sent" : "reminder_failed",
      idempotencyKey: `reminder:${loanId}:${args.reminderDate}:${args.status}`,
      detail: `via ${args.channel}`,
    });
    if (inserted && args.status === "sent") await ctx.db.patch(loanId, { lastReminderDate: args.reminderDate });
    return { ok: true as const, duplicate: !inserted };
  },
});

/** Failed n8n executions, reported by the error workflow. One record per execution. */
export const recordFailure = internalMutation({
  args: { executionId: v.string(), workflow: v.string(), node: v.optional(v.string()), message: v.string() },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationFailures")
      .withIndex("by_executionId", (q) => q.eq("executionId", args.executionId))
      .unique();
    if (existing) return { ok: true as const, duplicate: true };
    await ctx.db.insert("automationFailures", {
      executionId: args.executionId.slice(0, 64),
      workflow: args.workflow.slice(0, 120),
      node: args.node?.slice(0, 120),
      message: args.message.slice(0, 500),
      at: Date.now(),
    });
    return { ok: true as const, duplicate: false };
  },
});
