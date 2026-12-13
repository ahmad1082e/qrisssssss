#!/usr/bin/env node
// Daily logical backup of the important FALYZX tables via the Supabase
// service role (PostgREST). There is no direct Postgres connection string on
// the server, so this exports table rows as gzipped JSON. It does NOT include
// the schema, auth.users, or storage objects; restoring means re-inserting
// rows into tables created by the migrations (auth users must exist first).
//
// Output: $FALYZX_BACKUP_DIR (default /var/backups/falyzx), dir 0700, file
// 0600, retention 14 days. The backup contains sensitive columns (api key
// hashes, webhook secrets, telegram tokens) — keep it root-only, never
// commit it to the repo.
//
// Usage:
//   node scripts/falyzx-backup.mjs              # create a backup
//   node scripts/falyzx-backup.mjs --verify F   # parse a backup, print row counts
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { loadEnvFile, supabaseRest, isMainModule } from "./_falyzx-env.mjs";

export const BACKUP_TABLES = [
  "merchants",
  "api_keys",
  "invoices",
  "notification_events",
  "webhook_deliveries",
  "profiles",
  "user_roles",
];
// Included when present; absence (migration not run yet) is not an error.
export const OPTIONAL_BACKUP_TABLES = [
  "webhook_outbox",
  "devices",
  "merchant_members",
  "merchant_subscriptions",
  "subscription_history",
  "subscription_requests",
  "support_tickets",
  "support_messages",
  "audit_logs",
  "report_downloads",
  "invoice_status_history",
  "system_maintenance",
  "system_incidents",
  "joy_analyses",
  "joy_daily_usage",
  "merchant_telegram_settings",
  "api_request_logs",
  "backup_runs",
  "rate_limit_buckets",
];
export const RETENTION_DAYS = 14;
// Indeks aman untuk halaman Backup web: metadata saja (nama file,
// ukuran, jumlah baris, hasil verifikasi). Isi backup tidak pernah
// masuk indeks. File 0600 di folder backup yang sama (0700).
export const BACKUP_INDEX_FILE = "backup-index.jsonl";
const PAGE_SIZE = 1000;

async function fetchAllRows(table) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const res = await supabaseRest(
      `${table}?select=*&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
    );
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 200);
      const error = new Error(`Backup tabel ${table} gagal: HTTP ${res.status} ${detail}`);
      error.status = res.status;
      throw error;
    }
    const page = await res.json();
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export async function createBackup(backupDir) {
  fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
  fs.chmodSync(backupDir, 0o700);

  const tables = {};
  const skipped = [];
  for (const table of BACKUP_TABLES) {
    tables[table] = await fetchAllRows(table);
  }
  for (const table of OPTIONAL_BACKUP_TABLES) {
    try {
      tables[table] = await fetchAllRows(table);
    } catch (error) {
      if (error.status === 404 || /PGRST205|42P01/.test(error.message)) {
        skipped.push(table);
      } else {
        throw error;
      }
    }
  }

  const payload = {
    format: "falyzx-logical-backup-v1",
    exported_at: new Date().toISOString(),
    skipped_tables: skipped,
    tables,
  };
  const stamp = payload.exported_at.replace(/[-:]/g, "").replace(/\..+$/, "").replace("T", "-");
  const finalPath = path.join(backupDir, `falyzx-backup-${stamp}.json.gz`);
  const tmpPath = `${finalPath}.tmp`;
  fs.writeFileSync(tmpPath, zlib.gzipSync(JSON.stringify(payload)), { mode: 0o600 });
  fs.chmodSync(tmpPath, 0o600);
  fs.renameSync(tmpPath, finalPath);

  // Retention: drop backups older than RETENTION_DAYS.
  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  for (const name of fs.readdirSync(backupDir)) {
    if (!/^falyzx-backup-.*\.json\.gz$/.test(name)) continue;
    const filePath = path.join(backupDir, name);
    if (fs.statSync(filePath).mtimeMs < cutoff) fs.unlinkSync(filePath);
  }

  const counts = Object.fromEntries(
    Object.entries(tables).map(([table, rows]) => [table, rows.length]),
  );

  // Verifikasi integritas nyata: baca ulang file yang baru ditulis.
  let verified = false;
  try {
    const check = verifyBackup(finalPath);
    verified =
      check.exportedAt === payload.exported_at &&
      Object.entries(counts).every(([table, count]) => check.counts[table] === count);
  } catch {
    verified = false;
  }
  const sizeBytes = fs.statSync(finalPath).size;
  const indexEntry = {
    exported_at: payload.exported_at,
    file: path.basename(finalPath),
    size_bytes: sizeBytes,
    counts,
    skipped_tables: skipped,
    verified,
  };
  const indexPath = path.join(backupDir, BACKUP_INDEX_FILE);
  fs.appendFileSync(indexPath, JSON.stringify(indexEntry) + "\n", { mode: 0o600 });
  fs.chmodSync(indexPath, 0o600);

  // Metadata yang sama ke tabel backup_runs bila migration Batch C
  // sudah dijalankan; belum ada = dilewati, backup tetap berhasil.
  try {
    const res = await supabaseRest("backup_runs?on_conflict=exported_at", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        exported_at: payload.exported_at,
        file_name: path.basename(finalPath),
        size_bytes: sizeBytes,
        table_counts: counts,
        skipped_tables: skipped,
        verified,
      }),
    });
    if (!res.ok && res.status !== 404) {
      console.warn(`catatan backup_runs gagal: HTTP ${res.status} (backup file tetap aman)`);
    }
  } catch (error) {
    console.warn(
      `catatan backup_runs gagal: ${error instanceof Error ? error.message : "unknown"} (backup file tetap aman)`,
    );
  }

  return { file: finalPath, counts, skipped, verified, sizeBytes };
}

/** Parse a backup file and return per-table row counts (restore rehearsal). */
export function verifyBackup(filePath) {
  const payload = JSON.parse(zlib.gunzipSync(fs.readFileSync(filePath)).toString("utf8"));
  if (payload.format !== "falyzx-logical-backup-v1" || typeof payload.tables !== "object") {
    throw new Error("Format file backup tidak dikenal.");
  }
  const counts = {};
  for (const [table, rows] of Object.entries(payload.tables)) {
    if (!Array.isArray(rows)) throw new Error(`Tabel ${table} di backup bukan array.`);
    counts[table] = rows.length;
  }
  return { exportedAt: payload.exported_at, counts, skipped: payload.skipped_tables ?? [] };
}

if (isMainModule(import.meta.url)) {
  loadEnvFile();
  const verifyIndex = process.argv.indexOf("--verify");
  try {
    if (verifyIndex >= 0) {
      const file = process.argv[verifyIndex + 1];
      if (!file) throw new Error("Pakai: --verify <file.json.gz>");
      const result = verifyBackup(file);
      console.log(`backup ok exported_at=${result.exportedAt}`);
      for (const [table, count] of Object.entries(result.counts)) {
        console.log(`${table}: ${count} baris`);
      }
      if (result.skipped.length) console.log(`dilewati (belum ada): ${result.skipped.join(", ")}`);
    } else {
      const backupDir = process.env.FALYZX_BACKUP_DIR || "/var/backups/falyzx";
      const result = await createBackup(backupDir);
      console.log(
        `backup selesai: ${result.file} (verifikasi: ${result.verified ? "ok" : "GAGAL"})`,
      );
      if (!result.verified) process.exitCode = 1;
      for (const [table, count] of Object.entries(result.counts)) {
        console.log(`${table}: ${count} baris`);
      }
      if (result.skipped.length) {
        console.log(`dilewati (belum ada): ${result.skipped.join(", ")}`);
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
