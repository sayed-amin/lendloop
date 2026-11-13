import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

/** The approved (on-loan) record for a tool, if any. One active loan per tool at a time. */
export async function activeLoan(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .first();
}
