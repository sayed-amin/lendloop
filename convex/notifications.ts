import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { firstName } from "./lib/auth";
import { RETRY_DELAYS_MS, type NotificationEvent } from "./lib/constants";
import { recordEvent } from "./lib/events";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, signRequest } from "./lib/hmac";

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Called inside the mutation that changes a loan's status, so the notification is
 * recorded atomically with the change (transactional outbox). Delivery happens in a
 * scheduled action with retries; nothing is lost if n8n is down.
 */
export async function enqueueNotification(
  ctx: MutationCtx,
  args: { loanId: Id<"loans">; event: NotificationEvent; recipientId: Id<"users"> },
): Promise<void> {
  const idempotencyKey = `${args.loanId}:${args.event}`;
  const existing = await ctx.db
    .query("outbox")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
    .unique();
  if (existing) return;
  const outboxId = await ctx.db.insert("outbox", {
    ...args,
    idempotencyKey,
    status: "pending",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.notifications.deliver, { outboxId });
}

/** Builds the minimal payload n8n needs to address and word one message. */
export const getDelivery = internalQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const item = await ctx.db.get(outboxId);
    if (!item || item.status !== "pending") return null;
    const [loan, recipient] = await Promise.all([ctx.db.get(item.loanId), ctx.db.get(item.recipientId)]);
    if (!loan || !recipient) return null;
    const tool = await ctx.db.get(loan.toolId);
    return {
      eventId: item.idempotencyKey,
      event: item.event,
      recipient: { firstName: firstName(recipient.name), email: recipient.email ?? null },
      tool: { name: tool?.name ?? "a tool" },
      loan: { startDate: loan.startDate, endDate: loan.endDate, status: loan.status },
    };
  },
});

export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => {
    const payload = await ctx.runQuery(internal.notifications.getDelivery, { outboxId });
    if (!payload) return;

    const url = process.env.N8N_NOTIFY_WEBHOOK_URL;
    const secret = process.env.CONVEX_TO_N8N_SECRET;
    let error: string | undefined;
    if (!url || !secret) {
      error = "N8N_NOTIFY_WEBHOOK_URL or CONVEX_TO_N8N_SECRET is not set";
    } else {
      const body = JSON.stringify(payload);
      const { timestamp, signature } = await signRequest(secret, "POST", new URL(url).pathname, body);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [TIMESTAMP_HEADER]: timestamp,
            [SIGNATURE_HEADER]: signature,
            "idempotency-key": payload.eventId,
          },
          body,
          signal: controller.signal,
        });
        // Require an explicit acknowledgement: n8n can answer 200 even when a workflow
        // crashes before its Respond node, which must not count as delivered.
        const ack = response.ok ? await response.json().catch(() => null) : null;
        if (!response.ok) error = `n8n responded with HTTP ${response.status}`;
        else if (ack?.ok !== true) error = "n8n did not acknowledge the event";
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      } finally {
        clearTimeout(timer);
      }
    }
    await ctx.runMutation(internal.notifications.recordAttempt, { outboxId, error });
  },
});

export const recordAttempt = internalMutation({
  args: { outboxId: v.id("outbox"), error: v.optional(v.string()) },
  handler: async (ctx, { outboxId, error }) => {
    const item = await ctx.db.get(outboxId);
    if (!item || item.status !== "pending") return;
    const attempts = item.attempts + 1;

    if (!error) {
      await ctx.db.patch(outboxId, { status: "delivered", attempts, deliveredAt: Date.now(), lastError: undefined });
      await recordEvent(ctx, {
        loanId: item.loanId,
        kind: "notification_sent",
        idempotencyKey: `notified:${item.idempotencyKey}`,
        detail: item.event,
      });
      return;
    }

    if (attempts <= RETRY_DELAYS_MS.length) {
      await ctx.db.patch(outboxId, { attempts, lastError: error });
      await ctx.scheduler.runAfter(RETRY_DELAYS_MS[attempts - 1], internal.notifications.deliver, { outboxId });
      return;
    }

    // Out of retries: mark failed so it shows on the admin page and can be retried by hand.
    await ctx.db.patch(outboxId, { status: "failed", attempts, lastError: error });
    await recordEvent(ctx, {
      loanId: item.loanId,
      kind: "notification_failed",
      idempotencyKey: `notify-failed:${item.idempotencyKey}:${attempts}`,
      detail: `${item.event}: ${error}`,
    });
    console.error(`Notification ${item.idempotencyKey} failed after ${attempts} attempts: ${error}`);
  },
});
