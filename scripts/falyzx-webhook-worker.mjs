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
import https from "node:https";
import net from "node:net";
import { loadEnvFile, supabaseRest, isMainModule } from "./_falyzx-env.mjs";
import { decryptWebhookSecret } from "./_webhook-secret.mjs";

export const BACKOFF_MINUTES = [1, 5, 15, 60, 240, 720, 1440];
export const MAX_ATTEMPTS = BACKOFF_MINUTES.length + 1;
const BATCH_LIMIT = 20;
const STALE_LOCK_MINUTES = 15;

export function nextAttemptDelayMinutes(attemptsAfterFailure) {
  // attemptsAfterFailure is 1-based: first failed worker attempt waits 1m.
  return BACKOFF_MINUTES[Math.min(attemptsAfterFailure - 1, BACKOFF_MINUTES.length - 1)];
}

function ipv4ToInt(ip) {
  const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return -1;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export function isPrivateOrReservedIp(rawIp) {
  const ip = (rawIp || "").trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] || "";
  const version = net.isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const val = ipv4ToInt(ip);
    if (val < 0) return true;
    const inCidr = (base, maskBits) => {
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
    if (net.isIP(tail) === 4) {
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
    if (isPrivateOrReservedIp(hostname)) {
      return { safe: false, reason: "IP privat/lokal dilarang." };
    }
    return {
      safe: true,
      addresses: [{ address: hostname, family: net.isIP(hostname) }],
    };
  }
  try {
    const resolved = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!resolved.length) return { safe: false, reason: "DNS tidak ter-resolve." };
    const addresses = [];
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        return { safe: false, reason: "Domain mengarah ke IP internal/privat." };
      }
      addresses.push({ address: entry.address, family: entry.family });
    }
    return { safe: true, addresses };
  } catch {
    return { safe: false, reason: "Gagal verifikasi DNS." };
  }
}

/**
 * Fungsi lookup kustom untuk node https.request yang mengabaikan nama host
 * dan mengembalikan alamat IP terpaku (pinned) yang sudah divalidasi.
 */
export function createPinnedLookup(addresses) {
  return (
    _hostname,
    options,
    callback,
  ) => {
    const cb = typeof options === "function" ? options : callback;
    const opts = typeof options === "object" && options !== null ? options : {};

    if (!addresses || addresses.length === 0) {
      cb(new Error("Alamat IP terpaku kosong."));
      return;
    }

    if (opts.all) {
      cb(null, addresses);
    } else {
      cb(null, addresses[0].address, addresses[0].family);
    }
  };
}

/**
 * Melakukan pengiriman HTTP POST via HTTPS dengan IP terpaku (pinned IP).
 */
export async function pinnedHttpsPost(
  rawUrl,
  addresses,
  options,
) {
  if (!addresses || addresses.length === 0) {
    throw new Error("Daftar alamat IP terpaku tidak boleh kosong.");
  }
  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error("Alamat IP terpaku termasuk rentang privat/lokal yang dilarang.");
    }
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("URL webhook tidak valid.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("URL webhook wajib menggunakan protokol https://.");
  }

  const cleanHostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isIpLiteral = net.isIP(cleanHostname) !== 0;

  let hostHeader = cleanHostname;
  if (net.isIP(cleanHostname) === 6) {
    hostHeader = `[${cleanHostname}]`;
  }
  if (parsed.port && parsed.port !== "443") {
    hostHeader += `:${parsed.port}`;
  }

  const reqHeaders = {};
  for (const [k, v] of Object.entries(options.headers)) {
    const lk = k.toLowerCase();
    if (lk !== "host" && lk !== "content-length") {
      reqHeaders[k] = v;
    }
  }
  reqHeaders["host"] = hostHeader;
  reqHeaders["content-length"] = String(Buffer.byteLength(options.body));

  const port = parsed.port ? Number.parseInt(parsed.port, 10) : 443;
  const pathStr = (parsed.pathname || "/") + parsed.search;

  const reqOptions = {
    hostname: parsed.hostname,
    port,
    path: pathStr,
    method: "POST",
    headers: reqHeaders,
    lookup: createPinnedLookup(addresses),
    servername: isIpLiteral ? undefined : cleanHostname,
  };

  const timeoutMs = options.timeoutMs ?? 10000;

  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const req = https.request(reqOptions, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        cleanup();
        res.resume();
        settled = true;
        reject(new Error(`Redirect webhook tidak diikuti (HTTP ${status}).`));
        return;
      }

      const chunks = [];
      let totalBytes = 0;

      res.on("data", (chunk) => {
        if (settled) return;
        if (totalBytes < 8192) {
          const needed = 8192 - totalBytes;
          const toTake = chunk.subarray(0, needed);
          chunks.push(toTake);
          totalBytes += toTake.length;
          if (totalBytes >= 8192) {
            res.destroy();
          }
        }
      });

      res.on("end", () => {
        if (settled) return;
        cleanup();
        settled = true;
        const bodyText = Buffer.concat(chunks).toString("utf8");
        resolve({ status, bodyText });
      });

      res.on("close", () => {
        if (settled) return;
        cleanup();
        settled = true;
        const bodyText = Buffer.concat(chunks).toString("utf8");
        resolve({ status, bodyText });
      });

      res.on("error", (err) => {
        if (settled) return;
        cleanup();
        settled = true;
        reject(err);
      });
    });

    req.on("error", (err) => {
      if (settled) return;
      cleanup();
      settled = true;
      reject(err);
    });

    timer = setTimeout(() => {
      if (settled) return;
      req.destroy(new Error("Timeout pengiriman webhook."));
    }, timeoutMs);

    req.write(options.body);
    req.end();
  });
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
  // "" = kosong, null = terenkripsi tapi kunci server hilang/berubah.
  return decryptWebhookSecret((matching || keys[0])?.webhook_secret || "");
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
    if (!urlCheck.safe || !urlCheck.addresses || urlCheck.addresses.length === 0) {
      responseBody = `Diblokir pemeriksaan keamanan: ${urlCheck.reason || "URL atau alamat IP tidak diizinkan"}`;
    } else {
      const secret = await fetchWebhookSecret(row.merchant_id, row.target_url);
      if (!secret) {
        responseBody =
          secret === null
            ? "Webhook tidak dikirim: secret webhook terenkripsi tidak bisa dibuka. Periksa kunci enkripsi server atau putar secret webhook di dashboard."
            : "Webhook tidak dikirim: secret webhook kosong.";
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
        const result = await pinnedHttpsPost(row.target_url, urlCheck.addresses, {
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
          timeoutMs: 10000,
        });
        status = result.status;
        responseBody = result.bodyText.slice(0, 500);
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
