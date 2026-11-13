import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CATEGORIES, CONDITIONS, LOAN_STATUSES, NOTIFICATION_EVENTS } from "./lib/constants";

export const categoryValidator = v.union(...CATEGORIES.map((c) => v.literal(c)));
export const conditionValidator = v.union(...CONDITIONS.map((c) => v.literal(c)));
export const loanStatusValidator = v.union(...LOAN_STATUSES.map((s) => v.literal(s)));
export const notificationEventValidator = v.union(...NOTIFICATION_EVENTS.map((e) => v.literal(e)));

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(), // Clerk issuer + subject, from the verified JWT
    name: v.string(), // display name; only the first name is shown to other users
    email: v.optional(v.string()), // used only to address notifications
    role: v.union(v.literal("admin"), v.literal("user")),
    trustedLender: v.boolean(),
  }).index("by_token", ["tokenIdentifier"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    // Soft delete keeps loan history auditable.
    removedAt: v.optional(v.number()),
    removedBy: v.optional(v.id("users")),
  })
    .index("by_owner", ["ownerId"])
    .index("by_removedAt_category", ["removedAt", "category"]),

  // A loan starts as a borrow request (pending) and moves through LOAN_STATUSES.
  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"), // denormalised from the tool so access checks need one read
    borrowerId: v.id("users"),
    startDate: v.string(), // YYYY-MM-DD
    endDate: v.string(), // YYYY-MM-DD, inclusive
    status: loanStatusValidator,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    lastReminderDate: v.optional(v.string()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_endDate", ["status", "endDate"]),

  // Transactional outbox for Convex -> n8n notifications. Written in the same
  // mutation as the status change, delivered by a scheduled action with retries.
  outbox: defineTable({
    loanId: v.id("loans"),
    event: notificationEventValidator,
    recipientId: v.id("users"),
    idempotencyKey: v.string(), // `${loanId}:${event}`, sent to n8n as the event id
    status: v.union(v.literal("pending"), v.literal("delivered"), v.literal("failed")),
    attempts: v.number(),
    lastError: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_status", ["status"]),

  // What happened in automation, per loan. Shown in the UI ("Reminder sent 2 days ago").
  automationEvents: defineTable({
    loanId: v.id("loans"),
    kind: v.union(
      v.literal("notification_sent"),
      v.literal("notification_failed"),
      v.literal("reminder_sent"),
      v.literal("reminder_failed"),
    ),
    idempotencyKey: v.string(),
    at: v.number(),
    detail: v.optional(v.string()),
  })
    .index("by_idempotencyKey", ["idempotencyKey"])
    .index("by_loan", ["loanId"]),

  // Failed n8n executions reported by the n8n error workflow, shown to admins.
  automationFailures: defineTable({
    executionId: v.string(),
    workflow: v.string(),
    node: v.optional(v.string()),
    message: v.string(),
    at: v.number(),
  }).index("by_executionId", ["executionId"]),
});
