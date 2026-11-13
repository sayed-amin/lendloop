import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query } from "./_generated/server";
import { getViewer, requireAdmin } from "./lib/auth";
import { isOverdue, todayUtc } from "./lib/dates";

// Admin queries return null for non-admins (enforced here, not in the UI).

export const loans = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (viewer?.role !== "admin") return null;
    const today = todayUtc();
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, owner, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Removed tool",
          toolRemoved: Boolean(tool?.removedAt),
          ownerName: owner?.name ?? "Unknown",
          borrowerName: borrower?.name ?? "Unknown",
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          overdue: loan.status === "approved" && isOverdue(loan.endDate, today),
        };
      }),
    );
  },
});

export const users = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (viewer?.role !== "admin") return null;
    const users = await ctx.db.query("users").take(500);
    return users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email ?? null,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get(userId);
    if (!user) throw new ConvexError("User not found.");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

/** Failed deliveries and failed n8n runs, so nothing fails silently. */
export const automationHealth = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (viewer?.role !== "admin") return null;
    const [failed, pending, n8nFailures] = await Promise.all([
      ctx.db.query("outbox").withIndex("by_status", (q) => q.eq("status", "failed")).order("desc").take(50),
      ctx.db.query("outbox").withIndex("by_status", (q) => q.eq("status", "pending")).take(200),
      ctx.db.query("automationFailures").order("desc").take(20),
    ]);
    return {
      pendingDeliveries: pending.length,
      failedDeliveries: failed.map((f) => ({
        _id: f._id,
        event: f.event,
        attempts: f.attempts,
        lastError: f.lastError ?? null,
        createdAt: f._creationTime,
      })),
      n8nFailures: n8nFailures.map((f) => ({
        _id: f._id,
        workflow: f.workflow,
        node: f.node ?? null,
        message: f.message,
        at: f.at,
      })),
    };
  },
});

export const retryDelivery = mutation({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    await requireAdmin(ctx);
    const item = await ctx.db.get(outboxId);
    if (!item || item.status !== "failed") throw new ConvexError("Only failed deliveries can be retried.");
    await ctx.db.patch(outboxId, { status: "pending", attempts: 0, lastError: undefined });
    await ctx.scheduler.runAfter(0, internal.notifications.deliver, { outboxId });
  },
});
