// HMAC-SHA256 request signing shared by both directions of the n8n integration.
//
// Signed string: `${timestamp}.${METHOD}.${path}.${body}`
// Headers:       X-LendLoop-Timestamp (unix seconds), X-LendLoop-Signature (sha256=<hex>)
//
// Binding method and path stops a signature captured on one endpoint from being
// replayed on another; the timestamp window limits replay of the same request.
// Uses Web Crypto, available in the Convex runtime, Node 18+ and browsers.

const encoder = new TextEncoder();

export const SIGNATURE_HEADER = "x-lendloop-signature";
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const DEFAULT_TOLERANCE_SECONDS = 300;

export function signingString(
  timestamp: string,
  method: string,
  path: string,
  body: string,
): string {
  return `${timestamp}.${method.toUpperCase()}.${path}.${body}`;
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signRequest(
  secret: string,
  method: string,
  path: string,
  body: string,
  nowMs: number = Date.now(),
): Promise<{ timestamp: string; signature: string }> {
  const timestamp = Math.floor(nowMs / 1000).toString();
  const hex = await hmacHex(secret, signingString(timestamp, method, path, body));
  return { timestamp, signature: `sha256=${hex}` };
}

// Constant-time comparison so response timing does not leak how many characters matched.
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export async function verifyRequest(args: {
  secret: string | undefined;
  method: string;
  path: string;
  body: string;
  timestamp: string | null;
  signature: string | null;
  nowMs?: number;
  toleranceSeconds?: number;
}): Promise<VerifyResult> {
  const { secret, method, path, body, timestamp, signature } = args;
  if (!secret) return { ok: false, reason: "signing secret not configured" };
  if (!timestamp || !signature) return { ok: false, reason: "missing signature headers" };
  const ts = Number(timestamp);
  const now = (args.nowMs ?? Date.now()) / 1000;
  const tolerance = args.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (!Number.isInteger(ts) || Math.abs(now - ts) > tolerance) {
    return { ok: false, reason: "timestamp outside allowed window" };
  }
  const expected = `sha256=${await hmacHex(secret, signingString(timestamp, method, path, body))}`;
  return timingSafeEqual(expected, signature) ? { ok: true } : { ok: false, reason: "bad signature" };
}
