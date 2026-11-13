import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { todayUtc } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyRequest } from "./lib/hmac";

// Endpoints called by n8n. Every request must carry a valid HMAC signature made with
// N8N_TO_CONVEX_SECRET (a different secret from CONVEX_TO_N8N_SECRET, used for calls to n8n).

const MAX_BODY_BYTES = 10_000;
const http = httpRouter();

function json(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

/** Returns the raw body if the request is authentic, otherwise a 4xx response. */
async function authenticate(request: Request): Promise<{ body: string } | { response: Response }> {
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) return { response: json(413, { error: "payload too large" }) };
  const result = await verifyRequest({
    secret: process.env.N8N_TO_CONVEX_SECRET,
    method: request.method,
    path: new URL(request.url).pathname,
    body,
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    signature: request.headers.get(SIGNATURE_HEADER),
  });
  if (!result.ok) {
    console.warn(`Rejected ${request.method} ${new URL(request.url).pathname}: ${result.reason}`);
    return { response: json(401, { error: "unauthorized" }) };
  }
  return { body };
}

function parseJson(body: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(body);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

const str = (value: unknown) => (typeof value === "string" ? value : undefined);

http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(request);
    if ("response" in auth) return auth.response;
    const today = todayUtc();
    const loans = await ctx.runQuery(internal.automation.overdueLoans, { today });
    return json(200, { today, loans });
  }),
});

http.route({
  path: "/n8n/reminders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(request);
    if ("response" in auth) return auth.response;
    const data = parseJson(auth.body);
    const loanId = str(data?.loanId);
    const reminderDate = str(data?.reminderDate);
    const status = str(data?.status);
    const channel = str(data?.channel) ?? "mock-log";
    if (!loanId || !reminderDate || (status !== "sent" && status !== "failed")) {
      return json(400, { error: "expected loanId, reminderDate and status ('sent' or 'failed')" });
    }
    const result = await ctx.runMutation(internal.automation.recordReminder, { loanId, reminderDate, status, channel });
    return json(result.ok ? 200 : 400, result);
  }),
});

http.route({
  path: "/n8n/failures",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticate(request);
    if ("response" in auth) return auth.response;
    const data = parseJson(auth.body);
    const executionId = str(data?.executionId);
    const workflow = str(data?.workflow);
    const message = str(data?.message);
    if (!executionId || !workflow || !message) {
      return json(400, { error: "expected executionId, workflow and message" });
    }
    const result = await ctx.runMutation(internal.automation.recordFailure, {
      executionId,
      workflow,
      node: str(data?.node),
      message,
    });
    return json(200, result);
  }),
});

export default http;
