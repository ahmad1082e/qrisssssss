#!/usr/bin/env node
// Real status-history probe, run by cron every 5 minutes on the production
// server. Each run measures the components below and appends one JSON line
// to $STATUS_HISTORY_FILE (default /var/lib/falyzx/status-history.jsonl,
// outside the app folder so it survives restarts and redeploys). The /status
// page reads that file; nothing here is invented — a component that cannot
// be measured (e.g. no Telegram token configured) is simply omitted.
//
// Measured: website (HTTP /), api (HTTP telegram webhook health route),
// database (Supabase query), webhook (recent delivery failure rate),
// telegram (Bot API getMe, token read from .env and never printed).
import fs from "node:fs";
import path from "node:path";
import { loadEnvFile, supabaseRest, isMainModule } from "./_falyzx-env.mjs";

export const HISTORY_RETENTION_DAYS = 90;
const SEVERITY = {
  OPERATIONAL: 0,
  MAINTENANCE: 1,
  DEGRADED: 2,
  PARTIAL_OUTAGE: 3,
  MAJOR_OUTAGE: 4,
};

export function worstStatus(statuses) {
  let worst = "OPERATIONAL";
  for (const status of statuses) {
    if ((SEVERITY[status] ?? 0) > SEVERITY[worst]) worst = status;
  }
  return worst;
}

async function timed(fn) {
  const start = performance.now();
  try {
    const status = await fn();
    return { status, latencyMs: Math.round(performance.now() - start) };
  } catch {
    return { status: "MAJOR_OUTAGE", latencyMs: Math.round(performance.now() - start) };
  }
}

export async function probeAll({ baseUrl, telegramToken }) {
  const services = {};

  services.website = await timed(async () => {
    const res = await fetch(`${baseUrl}/`, {
      signal: AbortSignal.timeout(10_000),
      redirect: "manual",
    });
    await res.arrayBuffer().catch(() => {});
    if (res.status >= 200 && res.status < 400) return "OPERATIONAL";
    return res.status >= 500 ? "MAJOR_OUTAGE" : "DEGRADED";
  });

  services.api = await timed(async () => {
    const res = await fetch(`${baseUrl}/api/public/telegram/webhook`, {
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json().catch(() => ({}));
    return res.ok && body.ok === true ? "OPERATIONAL" : "DEGRADED";
  });

  services.database = await timed(async () => {
    const res = await supabaseRest("invoices?select=id&limit=1");
    await res.arrayBuffer().catch(() => {});
    return res.ok ? "OPERATIONAL" : "PARTIAL_OUTAGE";
  });

  services.webhook = await timed(async () => {
    const res = await supabaseRest(
      "webhook_deliveries?select=succeeded&order=created_at.desc&limit=30",
    );
    if (!res.ok) return "DEGRADED";
    const deliveries = await res.json();
    if (Array.isArray(deliveries) && deliveries.length > 5) {
      const failed = deliveries.filter((d) => !d.succeeded).length;
      if ((failed / deliveries.length) * 100 > 40) return "DEGRADED";
    }
    return "OPERATIONAL";
  });

  if (telegramToken) {
    services.telegram = await timed(async () => {
      const res = await fetch(`https://api.telegram.org/bot${telegramToken}/getMe`, {
        signal: AbortSignal.timeout(10_000),
      });
      const body = await res.json().catch(() => ({}));
      return res.ok && body.ok === true ? "OPERATIONAL" : "DEGRADED";
    });
  }

  return {
    ts: new Date().toISOString(),
    overall: worstStatus(Object.values(services).map((s) => s.status)),
    services,
  };
}

export function appendHistoryEntry(historyFile, entry) {
  fs.mkdirSync(path.dirname(historyFile), { recursive: true, mode: 0o755 });
  fs.appendFileSync(historyFile, `${JSON.stringify(entry)}\n`, { mode: 0o644 });
  try {
    fs.chmodSync(historyFile, 0o644);
  } catch {
    // Permissions are best-effort; the app only needs read access.
  }
  // Prune entries older than the retention window.
  const cutoff = Date.now() - HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const lines = fs.readFileSync(historyFile, "utf8").split("\n").filter(Boolean);
  const kept = lines.filter((line) => {
    try {
      return Date.parse(JSON.parse(line).ts) >= cutoff;
    } catch {
      return false;
    }
  });
  if (kept.length !== lines.length) {
    fs.writeFileSync(historyFile, `${kept.join("\n")}\n`, { mode: 0o644 });
  }
}

if (isMainModule(import.meta.url)) {
  loadEnvFile();
  const historyFile =
    process.env.STATUS_HISTORY_FILE || "/var/lib/falyzx/status-history.jsonl";
  const baseUrl = (process.env.FALYZX_APP_BASE_URL || "http://127.0.0.1:3000").replace(
    /\/+$/,
    "",
  );
  const entry = await probeAll({
    baseUrl,
    telegramToken: (process.env.TELEGRAM_BOT_TOKEN || "").trim(),
  });
  appendHistoryEntry(historyFile, entry);
  const parts = Object.entries(entry.services)
    .map(([id, svc]) => `${id}=${svc.status}(${svc.latencyMs}ms)`)
    .join(" ");
  console.log(`${entry.ts} overall=${entry.overall} ${parts}`);
}
