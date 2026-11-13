import { ConvexError } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getViewer, isAdminEmail } from "./lib/auth";

/**
 * Creates or refreshes the signed-in user's record from their verified identity.
 * Roles come only from the server-side ADMIN_EMAILS setting, never from the client,
 * and are re-evaluated at every sign-in.
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Please sign in first.");
    const name = identity.name ?? identity.givenName ?? identity.nickname ?? "Neighbour";
    const email = identity.email;
    const role = isAdminEmail(email, identity.emailVerified) ? "admin" : "user";

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();
    if (existing) {
      if (existing.name !== name || existing.email !== email || existing.role !== role) {
        await ctx.db.patch(existing._id, { name, email, role });
      }
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      role,
      trustedLender: false,
    });
  },
});

export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const user = await getViewer(ctx);
    if (!user) return null;
    return { _id: user._id, name: user.name, role: user.role, trustedLender: user.trustedLender };
  },
});
