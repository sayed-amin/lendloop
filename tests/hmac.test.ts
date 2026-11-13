import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signRequest, signingString, timingSafeEqual, verifyRequest } from "../convex/lib/hmac";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;

describe("HMAC request signing", () => {
  it("matches Node's crypto HMAC, as computed in the n8n Code nodes", async () => {
    const body = JSON.stringify({ eventId: "abc:request_created" });
    const { timestamp, signature } = await signRequest(SECRET, "POST", "/webhook/lendloop-request", body, NOW);
    const expected = createHmac("sha256", SECRET)
      .update(signingString(timestamp, "POST", "/webhook/lendloop-request", body))
      .digest("hex");
    expect(signature).toBe(`sha256=${expected}`);
  });

  it("accepts a valid signature", async () => {
    const { timestamp, signature } = await signRequest(SECRET, "GET", "/n8n/overdue-loans", "", NOW);
    const result = await verifyRequest({ secret: SECRET, method: "GET", path: "/n8n/overdue-loans", body: "", timestamp, signature, nowMs: NOW });
    expect(result.ok).toBe(true);
  });

  it.each([
    ["tampered body", { body: '{"status":"sent"}' }],
    ["other path", { path: "/n8n/failures" }],
    ["other method", { method: "PUT" }],
    ["wrong secret", { secret: "other" }],
    ["stale timestamp", { nowMs: NOW + 10 * 60_000 }],
    ["missing secret", { secret: undefined }],
  ])("rejects %s", async (_label, change) => {
    const body = '{"status":"failed"}';
    const { timestamp, signature } = await signRequest(SECRET, "POST", "/n8n/reminders", body, NOW);
    const result = await verifyRequest({
      secret: SECRET,
      method: "POST",
      path: "/n8n/reminders",
      body,
      timestamp,
      signature,
      nowMs: NOW,
      ...change,
    });
    expect(result.ok).toBe(false);
  });

  it("rejects missing headers", async () => {
    const result = await verifyRequest({ secret: SECRET, method: "GET", path: "/", body: "", timestamp: null, signature: null });
    expect(result).toEqual({ ok: false, reason: "missing signature headers" });
  });

  it("compares in constant time and handles length differences", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
  });
});
