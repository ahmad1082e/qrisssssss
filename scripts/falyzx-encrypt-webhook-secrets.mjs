#!/usr/bin/env node
// Migrasi satu kali: enkripsi api_keys.webhook_secret yang masih plaintext.
//
// Secret baru dari rotasi dashboard sudah terenkripsi otomatis bila kunci
// enkripsi server tersedia (src/lib/webhook-secret.server.ts); script ini
// menutup baris lama yang tersimpan sebelum enkripsi aktif. Baris yang
// sudah terenkripsi dilewati, jadi aman dijalankan ulang.
//
// Pakai (di server produksi, membaca .env aplikasi):
//   node scripts/falyzx-encrypt-webhook-secrets.mjs           # dry-run, hitung saja
//   node scripts/falyzx-encrypt-webhook-secrets.mjs --apply   # tulis enkripsi
//
// Tanpa kunci enkripsi (WEBHOOK_SECRET_ENCRYPTION_KEY / SESSION_SECRET /
// CHECKOUT_TOKEN_SECRET, min 16 karakter) script berhenti dengan error dan
// tidak menulis apa pun. Nilai secret/ciphertext tidak pernah dicetak.
import { loadEnvFile, supabaseRest, isMainModule } from "./_falyzx-env.mjs";
import {
  encryptWebhookSecretForStorage,
  isEncryptedWebhookSecret,
  webhookSecretEncryptionConfigured,
} from "./_webhook-secret.mjs";

export const MAX_ROWS = 1000;

export function buildRowsQuery() {
  const params = new URLSearchParams({
    select: "id,webhook_secret",
    webhook_secret: "not.is.null",
    order: "created_at.asc",
    limit: String(MAX_ROWS),
  });
  return `api_keys?${params.toString()}`;
}

async function readError(res, aksi) {
  const detail = (await res.text()).slice(0, 200);
  return new Error(`Enkripsi secret webhook ${aksi} gagal: HTTP ${res.status} ${detail}`);
}

export async function runEncryptWebhookSecrets({ dryRun = true, rest = supabaseRest } = {}) {
  if (!webhookSecretEncryptionConfigured()) {
    throw new Error(
      "Kunci enkripsi server belum terkonfigurasi. Isi WEBHOOK_SECRET_ENCRYPTION_KEY " +
        "(atau SESSION_SECRET/CHECKOUT_TOKEN_SECRET, min 16 karakter) di .env server, lalu jalankan lagi. " +
        "Tidak ada baris yang diubah.",
    );
  }

  const res = await rest(buildRowsQuery());
  if (!res.ok) throw await readError(res, "membaca api_keys");
  const rows = await res.json();
  const list = Array.isArray(rows) ? rows : [];

  let alreadyEncrypted = 0;
  let plaintext = 0;
  let encrypted = 0;
  for (const row of list) {
    const stored = row?.webhook_secret;
    if (!stored) continue;
    if (isEncryptedWebhookSecret(stored)) {
      alreadyEncrypted += 1;
      continue;
    }
    plaintext += 1;
    if (dryRun) continue;
    const patch = await rest(`api_keys?id=eq.${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ webhook_secret: encryptWebhookSecretForStorage(stored) }),
    });
    if (!patch.ok) throw await readError(patch, "menulis baris terenkripsi");
    encrypted += 1;
  }

  return { total: list.length, alreadyEncrypted, plaintext, encrypted };
}

if (isMainModule(import.meta.url)) {
  loadEnvFile();
  const dryRun = !process.argv.includes("--apply");
  try {
    const result = await runEncryptWebhookSecrets({ dryRun });
    console.log(
      `secret webhook: ${result.total} baris, ${result.alreadyEncrypted} sudah terenkripsi, ` +
        `${result.plaintext} plaintext` +
        (dryRun
          ? " (dry-run, tidak ada yang ditulis; pakai --apply untuk mengenkripsi)."
          : `, ${result.encrypted} baru dienkripsi.`),
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
