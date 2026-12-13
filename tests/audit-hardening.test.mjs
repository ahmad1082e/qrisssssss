/**
 * Regresi audit 2026-12-14: scope API key, isolasi sandbox, permission,
 * rate limit IP tepercaya, persistensi (logika murni).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const {
  resolveKeyAccess,
  keyHasScope,
  keyCanAccessInvoice,
  invoiceEnvironment,
  stripSandboxMarkers,
  sandboxTaggedFields,
  isKeyExpired,
} = await import("../src/lib/api-key-scope.ts");
const { can } = await import("../src/lib/team-shared.ts");

test("key sandbox tidak punya scope ingest dan tidak bisa menyentuh invoice live", () => {
  const access = resolveKeyAccess({ key_prefix: "csk_test_ab", label: "Sandbox Key" });
  assert.equal(access.environment, "sandbox");
  assert.equal(keyHasScope(access, "ingest:write"), false);
  assert.equal(keyHasScope(access, "device:heartbeat"), false);
  assert.equal(
    keyCanAccessInvoice(access, { environment: "live", description: "order", external_id: "X1" }),
    false,
  );
  assert.equal(
    keyCanAccessInvoice(access, { environment: "sandbox", description: null, external_id: null }),
    true,
  );
  // Kolom scopes jahat pun tidak memberi ingest ke sandbox.
  const evil = resolveKeyAccess({
    key_prefix: "csk_test_ab",
    label: "x",
    environment: "sandbox",
    scopes: ["ingest:write", "invoices:read"],
  });
  assert.equal(keyHasScope(evil, "ingest:write"), false);
});

test("key forwarder Android hanya ingest+heartbeat; key live lama tetap penuh", () => {
  const fwd = resolveKeyAccess({ key_prefix: "csk_live_ab", label: "Android: Samsung SM-A" });
  assert.deepEqual(fwd.scopes.sort(), ["device:heartbeat", "ingest:write"]);
  assert.equal(keyHasScope(fwd, "invoices:create"), false);
  assert.equal(keyHasScope(fwd, "balance:read"), false);
  const live = resolveKeyAccess({ key_prefix: "csk_live_cd", label: "Default" });
  assert.equal(keyHasScope(live, "invoices:create"), true);
  assert.equal(keyHasScope(live, "ingest:write"), true);
});

test("environment invoice dari kolom server menang atas marker teks", () => {
  assert.equal(
    invoiceEnvironment({ environment: "live", description: "[SANDBOX] palsu", external_id: "SANDBOX-1" }),
    "live",
  );
  assert.equal(
    invoiceEnvironment({ environment: "sandbox", description: "biasa", external_id: "ORD-1" }),
    "sandbox",
  );
  // Baris lama tanpa kolom: marker lama tetap terbaca.
  assert.equal(invoiceEnvironment({ description: "[SANDBOX] lama" }), "sandbox");
  assert.equal(invoiceEnvironment({ description: "order biasa" }), "live");
});

test("marker sandbox dari input live dibersihkan; penanda sandbox dari server", () => {
  const clean = stripSandboxMarkers({
    description: "[SANDBOX] Order asli",
    externalId: "SANDBOX-ORD-9",
  });
  assert.equal(clean.hadMarker, true);
  assert.equal(clean.description, "Order asli");
  assert.equal(clean.externalId, "ORD-9");
  const tagged = sandboxTaggedFields({
    description: "[SANDBOX] [SANDBOX] tes",
    externalId: "SANDBOX-x",
    fallbackSuffix: "1",
  });
  assert.equal(tagged.description, "[SANDBOX] tes");
  assert.equal(tagged.externalId, "SANDBOX-x");
});

test("key kedaluwarsa ditolak", () => {
  const access = resolveKeyAccess({
    key_prefix: "csk_live_ab",
    label: "Android: HP",
    expires_at: "2020-01-01T00:00:00Z",
  });
  assert.equal(isKeyExpired(access, new Date("2026-12-14T00:00:00Z")), true);
  const fresh = resolveKeyAccess({ key_prefix: "csk_live_ab", label: "Default" });
  assert.equal(isKeyExpired(fresh), false);
});

test("admin merchant bukan owner untuk aksi sensitif", () => {
  assert.equal(can("admin", "subscription.manage"), false);
  assert.equal(can("admin", "backup.view"), false);
  assert.equal(can("admin", "api_keys.manage"), false);
  assert.equal(can("admin", "team.manage"), false);
  assert.equal(can("owner", "subscription.manage"), true);
  assert.equal(can("viewer", "settings.manage"), false);
});

test("ingest dan API invoice menegakkan scope di kode (bukan hanya UI)", () => {
  const ingest = fs.readFileSync("src/routes/api/public/ingest/notification.ts", "utf8");
  assert.match(ingest, /owner\.access\.environment !== "live"/);
  assert.match(ingest, /keyHasScope\(owner\.access, "ingest:write"\)/);
  const invoices = fs.readFileSync("src/routes/api/public/invoices.ts", "utf8");
  assert.match(invoices, /keyHasScope\(owner\.access, "invoices:cancel"\)/);
  assert.match(invoices, /keyCanAccessInvoice\(owner\.access, envRow\)/);
  assert.doesNotMatch(invoices, /licenseKey\.startsWith\("csk_test_"\)/);
});

test("last_used_at dieksekusi dengan .then (builder Supabase lazy)", () => {
  const merchant = fs.readFileSync("src/lib/merchant.server.ts", "utf8");
  assert.match(merchant, /touchLastUsed/);
  assert.match(merchant, /\.eq\("id", apiKeyId\)\s*\n\s*\.then\(/);
});

test("login Android signOut scope local", () => {
  const appLogin = fs.readFileSync("src/lib/appLogin.server.ts", "utf8");
  assert.doesNotMatch(appLogin, /signOut\(\)/);
  assert.match(appLogin, /signOut\(\{ scope: "local" \}\)/);
});

test("naik paket berbayar hanya pengajuan; backup khusus admin global", () => {
  const sub = fs.readFileSync("src/lib/subscription.functions.ts", "utf8");
  assert.match(sub, /data\.plan !== "free" && !isGlobalAdmin/);
  assert.match(sub, /requestPlanUpgrade/);
  const ops = fs.readFileSync("src/lib/ops.functions.ts", "utf8");
  assert.match(ops, /requireAdminUser\(context\.userId\)/);
  assert.doesNotMatch(ops, /backup\.view/);
});

test("token pairing Telegram: viewer tidak dapat, webhook fail-closed + rotasi", () => {
  const dash = fs.readFileSync("src/lib/dashboard.functions.ts", "utf8");
  assert.doesNotMatch(dash, /\|\| "falyzx"/);
  assert.match(dash, /canManage \? \(data\?\.telegram_chat_id/);
  const webhook = fs.readFileSync("src/routes/api/public/telegram/webhook.ts", "utf8");
  assert.match(webhook, /fail-closed/);
  assert.match(webhook, /telegram_link_token: randomBytes\(24\)/);
  assert.doesNotMatch(webhook, /merchantId: merchant\.id/);
  assert.match(webhook, /tg_webhook_chat/);
});

test("preferensi/token Telegram persisten terenkripsi, bukan hanya memori", () => {
  const tg = fs.readFileSync("src/lib/telegram.server.ts", "utf8");
  assert.match(tg, /merchant_telegram_settings/);
  assert.match(tg, /aes-256-gcm/);
  assert.match(tg, /persisted/);
});

test("cache dibersihkan saat sign-out dan sesi kedaluwarsa redirect", () => {
  const layout = fs.readFileSync("src/routes/_authenticated/dashboard.tsx", "utf8");
  assert.match(layout, /queryClient\.clear\(\)/);
  assert.match(layout, /onAuthStateChange/);
  assert.match(layout, /\["workspace", userId\]/);
});

test("status publik di-cache, insiden persisten, Joy kuota persisten+fallback", () => {
  const mon = fs.readFileSync("src/lib/monitoring.server.ts", "utf8");
  assert.match(mon, /publicStatusCache/);
  assert.match(mon, /system_incidents/);
  const joy = fs.readFileSync("src/lib/joy.server.ts", "utf8");
  assert.match(joy, /falyzx_joy_usage_hit/);
  assert.match(joy, /refundQuota/);
  assert.match(joy, /source: "deterministic"/);
});

test("IP klien dari header tepercaya nginx, bukan entri pertama XFF", () => {
  const sec = fs.readFileSync("src/lib/security-helpers.server.ts", "utf8");
  assert.match(sec, /x-real-ip/);
  assert.match(sec, /parts\[parts\.length - 1\]/);
  const login = fs.readFileSync("src/routes/api/public/app/login.ts", "utf8");
  assert.match(login, /login_email:/);
  const ingest = fs.readFileSync("src/routes/api/public/ingest/notification.ts", "utf8");
  assert.match(ingest, /ingest_key:/);
});

test("schema.sql tidak membuka RLS lama dan setara migration", () => {
  const schema = fs.readFileSync("schema.sql", "utf8");
  assert.doesNotMatch(schema, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.api_keys/);
  assert.doesNotMatch(schema, /GRANT SELECT, INSERT, UPDATE ON public\.merchants/);
  assert.match(schema, /merchant_telegram_settings/);
  assert.match(schema, /system_incidents/);
  assert.match(schema, /JANGAN jalankan di production/);
});

test("env/ecosystem/backup mencakup fitur baru", () => {
  const env = fs.readFileSync(".env.example", "utf8");
  for (const name of ["GEMINI_API_KEY", "TELEGRAM_WEBHOOK_SECRET", "SESSION_SECRET", "FALYZX_BACKUP_INDEX_FILE"]) {
    assert.match(env, new RegExp(name));
  }
  assert.doesNotMatch(env, /VITE_SUPABASE_PROJECT_ID/);
  const eco = fs.readFileSync("ecosystem.config.cjs", "utf8");
  assert.match(eco, /GEMINI_API_KEY/);
  const backup = fs.readFileSync("scripts/falyzx-backup.mjs", "utf8");
  for (const table of ["devices", "merchant_members", "support_tickets", "system_incidents"]) {
    assert.match(backup, new RegExp(table));
  }
});

test("tidak ada tombol mati dan klaim pay berlebihan", () => {
  const index = fs.readFileSync("src/routes/index.tsx", "utf8");
  assert.doesNotMatch(index, /SUPPORT_LINK = "#"/);
  const pay = fs.readFileSync("src/routes/pay.$invoiceRef.tsx", "utf8");
  assert.doesNotMatch(pay, /REALTIME 24\/7|anti-delay|Standar QRIS Nasional/);
  assert.match(pay, /Tagihan Gagal Dimuat/);
});
