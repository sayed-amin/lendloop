import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { firstName, getViewer, requireViewer } from "./lib/auth";
import { isOverdue, todayUtc, validateLoanRange } from "./lib/dates";
import { recentActivity } from "./lib/events";
import { activeLoan } from "./lib/loans";
import { enqueueNotification } from "./notifications";

const NOT_YOURS = "You can only act on requests for your own tools or your own borrowing.";

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const viewer = await requireViewer(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt) throw new ConvexError("This tool is no longer listed.");
    if (tool.ownerId === viewer._id) throw new ConvexError("You cannot borrow your own tool.");
    const rangeError = validateLoanRange(startDate, endDate, todayUtc());
    if (rangeError) throw new ConvexError(rangeError);

    const open = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
      .filter((q) =>
        q.and(
          q.eq(q.field("toolId"), toolId),
          q.or(q.eq(q.field("status"), "pending"), q.eq(q.field("status"), "approved")),
        ),
      )
      .first();
    if (open) throw new ConvexError("You already have an open request for this tool.");

    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: viewer._id,
      startDate,
      endDate,
      status: "pending",
    });
    await enqueueNotification(ctx, { loanId, event: "request_created", recipientId: tool.ownerId });
    return loanId;
  },
});

/** Owner approves or declines a pending request for their tool. */
export const decide = mutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approve"), v.literal("decline")) },
  handler: async (ctx, { loanId, decision }) => {
    const viewer = await requireViewer(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.ownerId !== viewer._id) throw new ConvexError(NOT_YOURS);
    if (loan.status !== "pending") throw new ConvexError("This request has already been handled.");

    if (decision === "approve") {
      const tool = await ctx.db.get(loan.toolId);
      if (!tool || tool.removedAt) throw new ConvexError("This tool is no longer listed.");
      if (loan.endDate < todayUtc()) throw new ConvexError("The requested dates have passed. Decline instead.");
      // Convex mutations are serialisable transactions, so two approvals cannot both pass this check.
      if (await activeLoan(ctx, loan.toolId)) {
        throw new ConvexError("This tool is already on loan. Mark it returned first.");
      }
    }

    await ctx.db.patch(loanId, {
      status: decision === "approve" ? "approved" : "declined",
      decidedAt: Date.now(),
    });
    await enqueueNotification(ctx, {
      loanId,
      event: decision === "approve" ? "request_approved" : "request_declined",
      recipientId: loan.borrowerId,
    });
  },
});

/** Owner confirms the tool came back. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireViewer(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.ownerId !== viewer._id) throw new ConvexError(NOT_YOURS);
    if (loan.status !== "approved") throw new ConvexError("Only tools on loan can be marked returned.");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await enqueueNotification(ctx, { loanId, event: "loan_returned", recipientId: loan.borrowerId });
  },
});

/** Borrower withdraws a request that has not been decided yet. */
export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireViewer(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.borrowerId !== viewer._id) throw new ConvexError(NOT_YOURS);
    if (loan.status !== "pending") throw new ConvexError("Only pending requests can be cancelled.");
    await ctx.db.patch(loanId, { status: "cancelled", decidedAt: Date.now() });
    await enqueueNotification(ctx, { loanId, event: "request_cancelled", recipientId: loan.ownerId });
  },
});

/** "My requests": everything the viewer has asked to borrow. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const today = todayUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
      .order("desc")
      .take(100);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, owner, activity] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.ownerId),
          recentActivity(ctx, loan._id),
        ]);
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Removed tool",
          ownerFirstName: firstName(owner?.name),
          ownerTrusted: owner?.trustedLender ?? false,
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          overdue: loan.status === "approved" && isOverdue(loan.endDate, today),
          activity,
        };
      }),
    );
  },
});

/** "Incoming requests": requests for the viewer's tools. */
export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const today = todayUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id))
      .order("desc")
      .take(100);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, borrower, activity] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.borrowerId),
          recentActivity(ctx, loan._id),
        ]);
        return {
          _id: loan._id,
          toolName: tool?.name ?? "Removed tool",
          borrowerFirstName: firstName(borrower?.name),
          startDate: loan.startDate,
          endDate: loan.endDate,
          status: loan.status,
          overdue: loan.status === "approved" && isOverdue(loan.endDate, today),
          activity,
        };
      }),
    );
  },
});
