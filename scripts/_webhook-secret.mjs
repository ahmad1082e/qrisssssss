// Enkripsi secret webhook untuk script cron (worker outbox + migrasi).
// Kompatibel persis dengan src/lib/webhook-secret.server.ts: AES-256-GCM,
// format enc:v1:<iv base64>:<tag base64>:<data base64>, kunci =
// sha256(secret env), secret env minimal 16 karakter. Tidak pernah
// mencetak nilai secret atau ciphertext.
import crypto from "node:crypto";

export const ENCRYPTED_WEBHOOK_SECRET_PREFIX = "enc:v1:";

function encryptionKey() {
  const secret = (
    process.env.WEBHOOK_SECRET_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    process.env.CHECKOUT_TOKEN_SECRET
  )?.trim();
  if (!secret || secret.length < 16) return null;
  return crypto.createHash("sha256").update(secret).digest();
}

export function isEncryptedWebhookSecret(stored) {
  return typeof stored === "string" && stored.startsWith(ENCRYPTED_WEBHOOK_SECRET_PREFIX);
}

export function webhookSecretEncryptionConfigured() {
  return encryptionKey() !== null;
}

/** Tanpa kunci enkripsi, mengembalikan plaintext apa adanya (perilaku lama). */
export function encryptWebhookSecretForStorage(plain) {
  if (!plain || isEncryptedWebhookSecret(plain)) return plain;
  const key = encryptionKey();
  if (!key) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENCRYPTED_WEBHOOK_SECRET_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

/**
 * Secret plaintext dari nilai tersimpan: kosong -> "", plaintext lama ->
 * nilai itu sendiri, terenkripsi -> hasil dekripsi atau null bila kunci
 * tidak ada/salah (pemanggil tidak boleh menandatangani dengan ciphertext).
 */
export function decryptWebhookSecret(stored) {
  if (!stored) return "";
  if (!isEncryptedWebhookSecret(stored)) return stored;
  const key = encryptionKey();
  if (!key) return null;
  try {
    const [, , ivB64, tagB64, dataB64] = stored.split(":");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
