#!/usr/bin/env node
// Retensi teks mentah notifikasi FALYZX: raw_text di notification_events
// yang lebih tua dari 90 hari diganti placeholder. Barisnya TIDAK dihapus,
// jadi metadata (source, parsed_amount, match_result, matched_invoice_id,
// created_at) tetap ada untuk laporan dan penelusuran. Baris audit
// terstruktur (source AUDIT_*) tidak disentuh.
//
// Jalan di server produksi lewat cron harian (lihat falyzx-install-ops.sh),
// membaca .env aplikasi, tidak pernah mencetak raw_text atau secret.
// Batas jujur: backup logis lama (retensi 14 hari) masih bisa berisi teks
// sebelum di-redact sampai file backup itu sendiri kedaluwarsa.
//
// Pakai:
//   node scripts/falyzx-notification-retention.mjs            # redact
//   node scripts/falyzx-notification-retention.mjs --dry-run  # hitung saja
import { loadEnvFile, supabaseRest, isMainModule } from "./_falyzx-env.mjs";

export const RETENTION_DAYS = 90;
export const REDACTED_TEXT = "[teks notifikasi dihapus sesuai retensi 90 hari]";
export const BATCH_SIZE = 500;
export const MAX_BATCHES = 20;

export function retentionCutoffIso(now = new Date()) {
  return new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** Baris audit terstruktur dipertahankan; selain itu boleh di-redact. */
export function isRedactableSource(source) {
  return !(typeof source === "string" && source.startsWith("AUDIT_"));
}

export function buildCandidateQuery(cutoffIso) {
  const params = new URLSearchParams({
    select: "id",
    created_at: `lt.${cutoffIso}`,
    raw_text: `neq.${REDACTED_TEXT}`,
    source: "not.like.AUDIT_*",
    order: "created_at.asc",
    limit: String(BATCH_SIZE),
  });
  return `notification_events?${params.toString()}`;
}

async function readError(res, aksi) {
  const detail = (await res.text()).slice(0, 200);
  return new Error(`Retensi notifikasi ${aksi} gagal: HTTP ${res.status} ${detail}`);
}

export async function runRetention({ dryRun = false, now = new Date(), rest = supabaseRest } = {}) {
  const cutoff = retentionCutoffIso(now);
  let candidates = 0;
  let redacted = 0;
  let batches = 0;

  for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const res = await rest(buildCandidateQuery(cutoff));
    if (!res.ok) throw await readError(res, "membaca kandidat");
    const rows = await res.json();
    const ids = (Array.isArray(rows) ? rows : []).map((row) => row.id).filter(Boolean);
    candidates += ids.length;

    if (dryRun) {
      return { dryRun: true, candidates, redacted: 0, batches: 0, cutoff };
    }
    if (ids.length === 0) break;

    const patch = await rest(`notification_events?id=in.(${ids.join(",")})`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ raw_text: REDACTED_TEXT }),
    });
    if (!patch.ok) throw await readError(patch, "menghapus teks lama");
    redacted += ids.length;
    batches += 1;
    if (ids.length < BATCH_SIZE) break;
  }

  return { dryRun: false, candidates, redacted, batches, cutoff };
}

if (isMainModule(import.meta.url)) {
  loadEnvFile();
  const dryRun = process.argv.includes("--dry-run");
  try {
    const result = await runRetention({ dryRun });
    console.log(
      `retensi notifikasi${dryRun ? " (dry-run)" : ""}: cutoff=${result.cutoff} ` +
        `kandidat=${result.candidates} dihapus=${result.redacted} batch=${result.batches}`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
