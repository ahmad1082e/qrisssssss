// Shared helpers for the FALYZX server cron scripts (backup, status probe,
// webhook outbox worker). These run on the production server only, read
// credentials from the app .env file, and must never print secret values.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const APP_DIR =
  process.env.FALYZX_APP_DIR ||
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Parse a .env file without evaluating it. Existing process.env wins. */
export function loadEnvFile(envPath = path.join(APP_DIR, ".env")) {
  const values = {};
  let text = "";
  try {
    text = fs.readFileSync(envPath, "utf8");
  } catch {
    return values;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim().replace(/^export\s+/, "");
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return values;
}

export function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum terisi di .env server.");
  }
  return { url, serviceKey };
}

/**
 * PostgREST request with the service role key. New-style opaque keys
 * (sb_secret_...) go in the apikey header only; JWT keys also as Bearer.
 * Mirrors src/integrations/supabase/client.server.ts.
 */
export async function supabaseRest(pathname, init = {}) {
  const { url, serviceKey } = supabaseConfig();
  const headers = new Headers(init.headers || {});
  headers.set("apikey", serviceKey);
  if (!serviceKey.startsWith("sb_secret_") && !serviceKey.startsWith("sb_publishable_")) {
    headers.set("Authorization", `Bearer ${serviceKey}`);
  }
  return fetch(`${url}/rest/v1/${pathname}`, {
    ...init,
    headers,
    signal: init.signal || AbortSignal.timeout(30_000),
  });
}

export function isMainModule(metaUrl) {
  return process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(metaUrl);
}
