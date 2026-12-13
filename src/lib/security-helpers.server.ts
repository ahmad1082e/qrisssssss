import { createHmac, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return -1;
  }
  return ((parts[0]! << 24) | (parts[1]! << 16) | (parts[2]! << 8) | parts[3]!) >>> 0;
}

/**
 * Checks whether an IPv4 or IPv6 address belongs to private, loopback,
 * link-local, metadata, or reserved ranges that must never be targeted by SSRF.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  const version = isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const val = ipv4ToInt(ip);
    if (val < 0) return true;
    const inCidr = (base: string, maskBits: number) => {
      const baseInt = ipv4ToInt(base);
      const mask = maskBits === 0 ? 0 : (0xffffffff << (32 - maskBits)) >>> 0;
      return (val & mask) === (baseInt & mask);
    };
    return (
      inCidr("0.0.0.0", 8) ||
      inCidr("10.0.0.0", 8) ||
      inCidr("100.64.0.0", 10) ||
      inCidr("127.0.0.0", 8) ||
      inCidr("169.254.0.0", 16) ||
      inCidr("172.16.0.0", 12) ||
      inCidr("192.0.0.0", 24) ||
      inCidr("192.0.2.0", 24) ||
      inCidr("192.168.0.0", 16) ||
      inCidr("198.18.0.0", 15) ||
      inCidr("198.51.100.0", 24) ||
      inCidr("203.0.113.0", 24) ||
      inCidr("224.0.0.0", 4) ||
      inCidr("240.0.0.0", 4)
    );
  }

  if (ip === "::" || ip === "::1") return true;
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (isIP(tail) === 4) {
      return isPrivateOrReservedIp(tail);
    }
    const hexParts = tail.split(":");
    if (hexParts.length === 2) {
      const hi = Number.parseInt(hexParts[0] || "0", 16);
      const lo = Number.parseInt(hexParts[1] || "0", 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const mappedV4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIp(mappedV4);
      }
    }
    return true;
  }
  if (/^f[cd][0-9a-f]{2}:/.test(ip)) return true;
  if (/^fe[89ab][0-9a-f]:/.test(ip)) return true;
  if (/^ff[0-9a-f]{2}:/.test(ip)) return true;

  return false;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "ip6-localhost",
  "ip6-loopback",
]);

/**
 * Validates that a webhook target URL uses HTTPS, contains no embedded credentials,
 * does not target private/loopback/metadata hostnames or IP ranges, and resolves cleanly via DNS.
 */
export async function validateWebhookUrl(
  rawUrl: string,
  options?: { skipDnsLookup?: boolean },
): Promise<{ safe: boolean; reason?: string; normalizedUrl?: string }> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { safe: true, normalizedUrl: "" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { safe: false, reason: "Format URL webhook tidak valid." };
  }

  if (parsed.protocol !== "https:") {
    return { safe: false, reason: "URL webhook wajib menggunakan protokol https://." };
  }

  if (parsed.username || parsed.password) {
    return { safe: false, reason: "URL webhook tidak boleh menyertakan kredensial user:pass." };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".arpa")
  ) {
    return { safe: false, reason: "Host tujuan webhook tidak diizinkan (host internal/lokal)." };
  }

  if (isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      return { safe: false, reason: "Alamat IP tujuan webhook termasuk rentang privat/lokal yang dilarang." };
    }
    return { safe: true, normalizedUrl: parsed.toString() };
  }

  if (!options?.skipDnsLookup) {
    try {
      const addresses = await lookup(hostname, { all: true, verbatim: true });
      if (!addresses.length) {
        return { safe: false, reason: "Domain webhook tidak dapat di-resolve melalui DNS." };
      }
      for (const entry of addresses) {
        if (isPrivateOrReservedIp(entry.address)) {
          return {
            safe: false,
            reason: "Domain webhook mengarah ke alamat IP internal/privat yang dilarang.",
          };
        }
      }
    } catch {
      return { safe: false, reason: "Gagal memverifikasi DNS domain webhook tujuan." };
    }
  }

  return { safe: true, normalizedUrl: parsed.toString() };
}

function getActionTokenSecret(): string {
  const envSecret = (
    process.env["CHECKOUT_TOKEN_SECRET"] ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SESSION_SECRET"]
  )?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  throw new Error(
    "CRITICAL CONFIGURATION ERROR: CHECKOUT_TOKEN_SECRET, SUPABASE_SERVICE_ROLE_KEY, or SESSION_SECRET (min 16 chars) is required.",
  );
}

export function createPublicInvoiceCancelToken(
  invoiceId: string,
  invoiceRef: string,
  createdAt: string,
): string {
  return createHmac("sha256", getActionTokenSecret())
    .update(`cancel:${invoiceId}:${invoiceRef.toUpperCase()}:${createdAt}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyPublicInvoiceCancelToken(
  token: string | undefined | null,
  invoiceId: string,
  invoiceRef: string,
  createdAt: string,
): boolean {
  if (!token || typeof token !== "string") return false;
  const expected = createPublicInvoiceCancelToken(invoiceId, invoiceRef, createdAt);
  const left = Buffer.from(token.trim(), "utf8");
  const right = Buffer.from(expected, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function validateSafeHttpsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function validateAndSanitizeLogoPayload(
  buffer: Buffer,
  mimeType: string,
): { ok: boolean; sanitizedBuffer: Buffer; reason?: string } {
  if (buffer.length === 0) {
    return { ok: false, sanitizedBuffer: buffer, reason: "File gambar kosong." };
  }

  if (mimeType === "image/png") {
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47;
    return isPng
      ? { ok: true, sanitizedBuffer: buffer }
      : { ok: false, sanitizedBuffer: buffer, reason: "Header file PNG tidak valid." };
  }

  if (mimeType === "image/jpeg") {
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return isJpg
      ? { ok: true, sanitizedBuffer: buffer }
      : { ok: false, sanitizedBuffer: buffer, reason: "Header file JPEG tidak valid." };
  }

  if (mimeType === "image/webp") {
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";
    return isWebp
      ? { ok: true, sanitizedBuffer: buffer }
      : { ok: false, sanitizedBuffer: buffer, reason: "Header file WebP tidak valid." };
  }

  if (mimeType === "image/svg+xml") {
    const svgText = buffer.toString("utf8").trim();
    if (!svgText.includes("<svg")) {
      return { ok: false, sanitizedBuffer: buffer, reason: "Konten SVG tidak valid." };
    }
    const dangerousSvgPattern =
      /<script\b|<foreignObject\b|<iframe\b|<object\b|<embed\b|on[a-z]+\s*=|javascript:|vbscript:|data:text\/html|xlink:href\s*=\s*["']\s*(?!#)/i;
    if (dangerousSvgPattern.test(svgText)) {
      return {
        ok: false,
        sanitizedBuffer: buffer,
        reason: "File SVG ditolak karena mengandung elemen skrip/atribut aktif berbahaya.",
      };
    }
    return { ok: true, sanitizedBuffer: Buffer.from(svgText, "utf8") };
  }

  return { ok: false, sanitizedBuffer: buffer, reason: "Format gambar tidak diizinkan." };
}

export function maskSecretValue(secret: string | null | undefined, prefixLen = 6): string {
  if (!secret || !secret.trim()) return "";
  const clean = secret.trim();
  if (clean.length <= prefixLen + 4) return "••••••••";
  return `${clean.slice(0, prefixLen)}••••••••••••${clean.slice(-4)}`;
}

export function redactSensitiveLogText(text: string): string {
  return text
    .replace(/\b(Bearer\s+)[A-Za-z0-9._-]+/gi, "$1[REDACTED]")
    .replace(/\bcsk_(?:live|test)_[A-Za-z0-9]+\b/gi, "csk_***REDACTED***")
    .replace(/\bsb_secret_[A-Za-z0-9_-]+\b/gi, "sb_secret_***REDACTED***")
    .replace(/\b(?:\d{4}[ -]?){3}\d{4}\b/g, "****-****-****-****");
}

/**
 * IP klien dari header yang ditulis nginx di depan aplikasi.
 * Nginx wajib: proxy_set_header X-Real-IP $remote_addr; dan
 * proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
 * (atau menimpa XFF dengan $remote_addr). Karena itu X-Real-IP
 * didahulukan dan entri TERAKHIR XFF yang dipercaya (ditulis nginx),
 * bukan entri pertama yang bisa dipalsukan klien. Aplikasi tidak
 * boleh terekspos langsung tanpa nginx.
 */
export function extractClientIp(request: Request | null | undefined): string {
  if (!request?.headers) return "unknown-ip";
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp) !== 0) return realIp;
  const parts = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const last = parts[parts.length - 1];
  if (last && isIP(last) !== 0) return last;
  return "unknown-ip";
}
