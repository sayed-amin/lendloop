import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Category } from "./lib/constants";
import { DESCRIPTION_MAX, NAME_MAX } from "./lib/constants";
import { firstName, getViewer, requireViewer } from "./lib/auth";
import { activeLoan } from "./lib/loans";
import { enqueueNotification } from "./notifications";
import { categoryValidator, conditionValidator } from "./schema";

async function listedTools(ctx: QueryCtx, category?: Category) {
  return await ctx.db
    .query("tools")
    .withIndex("by_removedAt_category", (q) =>
      category ? q.eq("removedAt", undefined).eq("category", category) : q.eq("removedAt", undefined),
    )
    .collect();
}

function cleanToolInput(input: { name: string; description: string }) {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 2 || name.length > NAME_MAX) {
    throw new ConvexError(`The name must be 2 to ${NAME_MAX} characters.`);
  }
  if (description.length < 1 || description.length > DESCRIPTION_MAX) {
    throw new ConvexError(`The description must be 1 to ${DESCRIPTION_MAX} characters.`);
  }
  return { name, description };
}

/** Public page: available tools, name and category only. No owner details, no ids. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await listedTools(ctx);
    const available = [];
    for (const tool of tools) {
      if (!(await activeLoan(ctx, tool._id))) available.push({ name: tool.name, category: tool.category });
    }
    return available.sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Signed-in browse view: all listed tools with availability, filterable by category. */
export const list = query({
  args: { category: v.optional(categoryValidator) },
  handler: async (ctx, { category }) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const tools = await listedTools(ctx, category);
    const rows = await Promise.all(
      tools.map(async (tool) => {
        const [owner, loan, openRequest] = await Promise.all([
          ctx.db.get(tool.ownerId),
          activeLoan(ctx, tool._id),
          ctx.db
            .query("loans")
            .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
            .filter((q) => q.eq(q.field("borrowerId"), viewer._id))
            .first(),
        ]);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          available: !loan,
          onLoanUntil: loan?.endDate ?? null,
          owner: { firstName: firstName(owner?.name), trustedLender: owner?.trustedLender ?? false },
          isMine: tool.ownerId === viewer._id,
          viewerHasOpenRequest: Boolean(openRequest) || loan?.borrowerId === viewer._id,
        };
      }),
    );
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return [];
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id))
      .filter((q) => q.eq(q.field("removedAt"), undefined))
      .collect();
    return await Promise.all(
      tools.map(async (tool) => {
        const [loan, pending] = await Promise.all([
          activeLoan(ctx, tool._id),
          ctx.db
            .query("loans")
            .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
            .collect(),
        ]);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          available: !loan,
          pendingRequests: pending.length,
        };
      }),
    );
  },
});

const toolFields = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
};

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const viewer = await requireViewer(ctx);
    const { name, description } = cleanToolInput(args);
    return await ctx.db.insert("tools", {
      ownerId: viewer._id,
      name,
      description,
      category: args.category,
      condition: args.condition,
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    const viewer = await requireViewer(ctx);
    const tool = await ctx.db.get(toolId);
    // Same message for "missing" and "not yours", so ids cannot be probed.
    if (!tool || tool.removedAt || tool.ownerId !== viewer._id) {
      throw new ConvexError("You can only edit your own listings.");
    }
    const { name, description } = cleanToolInput(args);
    await ctx.db.patch(toolId, { name, description, category: args.category, condition: args.condition });
  },
});

/** Owners remove their own listing (when not on loan); admins can remove any listing. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const viewer = await requireViewer(ctx);
    const isAdmin = viewer.role === "admin";
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt || (tool.ownerId !== viewer._id && !isAdmin)) {
      throw new ConvexError("You can only remove your own listings.");
    }
    if (!isAdmin && (await activeLoan(ctx, toolId))) {
      throw new ConvexError("This tool is on loan. Mark it returned before removing the listing.");
    }

    await ctx.db.patch(toolId, { removedAt: Date.now(), removedBy: viewer._id });

    // Open requests can no longer be fulfilled: cancel them and tell the borrowers.
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .collect();
    for (const loan of pending) {
      await ctx.db.patch(loan._id, { status: "cancelled", decidedAt: Date.now() });
      await enqueueNotification(ctx, { loanId: loan._id, event: "request_cancelled", recipientId: loan.borrowerId });
    }
  },
});
