import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";

export function generateLicenseKey(environment: "live" | "test" = "live"): { key: string; prefix: string; hash: string } {
  const prefixTag = environment === "test" ? "csk_test_" : "csk_live_";
  const key = `${prefixTag}${randomBytes(20).toString("hex")}`;
  return { key, prefix: key.slice(0, 14), hash: hashLicenseKey(key) };
}

export function hashLicenseKey(key: string): string {
  return createHash("sha256").update(key.trim()).digest("hex");
}

export function signPayload(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

export function safeCompare(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function readBearerKey(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  const alt = request.headers.get("x-license-key") || request.headers.get("x-api-key");
  if (alt) return alt.trim();
  try {
    const url = new URL(request.url);
    const qKey = url.searchParams.get("apikey") || url.searchParams.get("api_key");
    if (qKey) return qKey.trim();
  } catch {}
  return null;
}
