#!/usr/bin/env node
// Webhook outbox worker, run by cron every minute on the production server.
// Sends due rows from public.webhook_outbox (webhooks that already failed
// their 3 immediate attempts) with the exact stored payload and the same
// headers/signature scheme as src/lib/webhooks.server.ts. The webhook secret
// is read from public.api_keys at send time and never printed.
//
// Backoff after each failed worker attempt: 1m, 5m, 15m, 1h, 4h, 12h, 24h;
// after 8 failed worker attempts the row is DEAD. If the outbox table does
// not exist yet (migration 20261213000000 not run), this exits quietly.
import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import { loadEnvFile, supabaseRest, isMainModule } from "./_falyzx-env.mjs";

export const BACKOFF_MINUTES = [1, 5, 15, 60, 240, 720, 1440];
export const MAX_ATTEMPTS = BACKOFF_MINUTES.length + 1;
const BATCH_LIMIT = 20;
const STALE_LOCK_MINUTES = 15;

export function nextAttemptDelayMinutes(attemptsAfterFailure) {
  // attemptsAfterFailure is 1-based: first failed worker attempt waits 1m.
  return BACKOFF_MINUTES[Math.min(attemptsAfterFailure - 1, BACKOFF_MINUTES.length - 1)];
}

export function isPrivateOrReservedIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  const lower = ip.toLowerCase();
  return (
    lower === "::1" ||
    lower === "::" ||
    lower.startsWith("fe80:") ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("::ffff:127.") ||
    lower.startsWith("::ffff:10.") ||
    lower.startsWith("::ffff:192.168.")
  );
}

/** SSRF re-check at retry time (DNS may have changed since enqueue). */
export async function validateTargetUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, reason: "Format URL tidak valid." };
  }
  if (parsed.protocol !== "https:") return { safe: false, reason: "URL wajib https." };
  if (parsed.username || parsed.password) {
    return { safe: false, reason: "URL tidak boleh berisi kredensial." };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".arpa")
  ) {
    return { safe: false, reason: "Host internal/lokal dilarang." };
  }
  if (net.isIP(hostname)) {
    return isPrivateOrReservedIp(hostname)
      ? { safe: false, reason: "IP privat/lokal dilarang." }
      : { safe: true };
  }
  try {
    const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!addresses.length) return { safe: false, reason: "DNS tidak ter-resolve." };
    if (addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
      return { safe: false, reason: "Domain mengarah ke IP internal/privat." };
    }
  } catch {
    return { safe: false, reason: "Gagal verifikasi DNS." };
  }
  return { safe: true };
}

async function patchOutbox(id, filter, values) {
  const res = await supabaseRest(`webhook_outbox?id=eq.${id}&${filter}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(values),
  });
  if (!res.ok) return [];
  return res.json();
}

async function fetchDueRows() {
  const nowIso = new Date().toISOString();
  const staleIso = new Date(Date.now() - STALE_LOCK_MINUTES * 60_000).toISOString();
  const query =
    `webhook_outbox?select=*&order=next_attempt_at.asc&limit=${BATCH_LIMIT}` +
    `&or=(and(status.in.(PENDING,FAILED),next_attempt_at.lte.${nowIso}),` +
    `and(status.eq.PROCESSING,locked_at.lt.${staleIso}))`;
  const res = await supabaseRest(query);
  if (res.status === 404) return null; // table not created yet
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    if (/PGRST205|42P01/.test(detail)) return null;
    throw new Error(`Baca webhook_outbox gagal: HTTP ${res.status} ${detail}`);
  }
  return res.json();
}

async function fetchWebhookSecret(merchantId, targetUrl) {
  const res = await supabaseRest(
    `api_keys?select=webhook_url,webhook_secret&merchant_id=eq.${merchantId}` +
      `&is_active=eq.true&webhook_url=not.is.null&order=created_at.desc&limit=10`,
  );
  if (!res.ok) return "";
  const keys = await res.json();
  const matching = keys.find((key) => key.webhook_url === targetUrl);
  return (matching || keys[0])?.webhook_secret || "";
}

async function recordDelivery(row, attempt, status, responseBody, succeeded) {
  await supabaseRest("webhook_deliveries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      merchant_id: row.merchant_id,
      invoice_id: row.invoice_id,
      target_url: row.target_url,
      attempt,
      response_status: status,
      response_body: responseBody.slice(0, 500),
      succeeded,
    }),
  }).catch(() => {});
}

export async function processOutboxOnce() {
  const rows = await fetchDueRows();
  if (rows === null) {
    console.log("webhook_outbox belum ada (migration belum dijalankan); worker dilewati.");
    return { skipped: true, delivered: 0, failed: 0, dead: 0 };
  }

  let delivered = 0;
  let failed = 0;
  let dead = 0;

  for (const row of rows) {
    // Claim the row so a second worker run cannot send it twice.
    const claimFilter =
      row.status === "PROCESSING"
        ? `status=eq.PROCESSING&locked_at=lt.${new Date(Date.now() - STALE_LOCK_MINUTES * 60_000).toISOString()}`
        : `status=eq.${row.status}`;
    const claimed = await patchOutbox(row.id, claimFilter, {
      status: "PROCESSING",
      locked_at: new Date().toISOString(),
    });
    if (!claimed.length) continue;

    const attempts = (row.attempts ?? 0) + 1;
    let status = null;
    let responseBody = "";

    const urlCheck = await validateTargetUrl(row.target_url);
    if (!urlCheck.safe) {
      responseBody = `Diblokir pemeriksaan keamanan: ${urlCheck.reason}`;
    } else {
      const secret = await fetchWebhookSecret(row.merchant_id, row.target_url);
      if (!secret) {
        responseBody = "Webhook tidak dikirim: secret webhook kosong.";
        await recordDelivery(row, 3 + attempts, null, responseBody, false);
        await patchOutbox(row.id, "status=eq.PROCESSING", {
          status: "DEAD",
          attempts,
          last_error: responseBody,
          locked_at: null,
        });
        continue;
      }
      const signature = crypto.createHmac("sha256", secret).update(row.payload).digest("hex");
      const signatureV2 = crypto
        .createHmac("sha256", secret)
        .update(`${row.signature_timestamp}.${row.payload}`)
        .digest("hex");
      try {
        const response = await fetch(row.target_url, {
          method: "POST",
          redirect: "error",
          headers: {
            "content-type": "application/json",
            "user-agent": "QRIS-Gateway-Webhook/2.0",
            "x-signature": `sha256=${signature}`,
            "x-signature-timestamp": row.signature_timestamp,
            "x-event": row.event,
            "x-falyzx-signature": signature,
            "x-falyzx-event": row.event,
            "x-factqris-signature": signature,
            "x-factqris-event": row.event,
            "x-casaku-signature": signature,
            "x-casaku-event": row.event,
            "x-falyzx-signature-v2": `sha256=${signatureV2}`,
          },
          body: row.payload,
          signal: AbortSignal.timeout(10_000),
        });
        status = response.status;
        const reader = response.body?.getReader();
        if (reader) {
          const chunks = [];
          let total = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) { chunks.push(value); total += value.length; if (total >= 8192) { await reader.cancel().catch(() => {}); break; } }
          }
          responseBody = Buffer.concat(chunks).toString("utf8").slice(0, 500);
        }
      } catch (error) {
        responseBody = error instanceof Error ? error.message : "network error";
      }
    }

    const succeeded = status !== null && status >= 200 && status < 300;
    // Attempts 1-3 were the immediate tries in webhooks.server.ts.
    await recordDelivery(row, 3 + attempts, status, responseBody, succeeded);

    if (succeeded) {
      delivered += 1;
      await patchOutbox(row.id, "status=eq.PROCESSING", {
        status: "DELIVERED",
        attempts,
        delivered_at: new Date().toISOString(),
        last_error: null,
        last_response_status: status,
        locked_at: null,
      });
    } else if (attempts >= MAX_ATTEMPTS) {
      dead += 1;
      await patchOutbox(row.id, "status=eq.PROCESSING", {
        status: "DEAD",
        attempts,
        last_error: (status !== null ? `HTTP ${status}: ${responseBody}` : responseBody).slice(0, 500),
        last_response_status: status,
        locked_at: null,
      });
    } else {
      failed += 1;
      await patchOutbox(row.id, "status=eq.PROCESSING", {
        status: "FAILED",
        attempts,
        next_attempt_at: new Date(
          Date.now() + nextAttemptDelayMinutes(attempts) * 60_000,
        ).toISOString(),
        last_error: (status !== null ? `HTTP ${status}: ${responseBody}` : responseBody).slice(0, 500),
        last_response_status: status,
        locked_at: null,
      });
    }
  }

  if (rows.length) {
    console.log(
      `webhook worker: ${rows.length} antrean diproses, ${delivered} terkirim, ${failed} gagal (retry), ${dead} DEAD.`,
    );
  }
  return { skipped: false, delivered, failed, dead };
}

if (isMainModule(import.meta.url)) {
  loadEnvFile();
  try {
    await processOutboxOnce();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
