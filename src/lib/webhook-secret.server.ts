import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Enkripsi secret webhook merchant saat disimpan di DB (api_keys.webhook_secret).
 *
 * Mengikuti pola enkripsi custom bot token Telegram
 * (src/lib/telegram.server.ts): AES-256-GCM, format
 * enc:v1:<iv base64>:<tag base64>:<data base64>, kunci = sha256(secret env).
 *
 * Perilaku agar webhook yang berjalan tidak putus:
 * - Bila tidak ada kunci enkripsi di env server, secret disimpan plaintext
 *   seperti perilaku lama.
 * - Bila kunci tersedia, secret baru (rotasi) disimpan terenkripsi.
 * - Secret lama yang masih plaintext tetap terbaca apa adanya.
 * - Secret terenkripsi yang tidak bisa dibuka (kunci hilang/berubah)
 *   menghasilkan null; pemanggil tidak boleh menandatangani payload
 *   dengan ciphertext-nya. Perbaikannya: kembalikan kunci lama, atau
 *   putar secret webhook di dashboard.
 */

export const ENCRYPTED_WEBHOOK_SECRET_PREFIX = "enc:v1:";

function encryptionKey(): Buffer | null {
  const secret = (
    process.env["WEBHOOK_SECRET_ENCRYPTION_KEY"] ||
    process.env["SESSION_SECRET"] ||
    process.env["CHECKOUT_TOKEN_SECRET"]
  )?.trim();
  if (!secret || secret.length < 16) return null;
  return createHash("sha256").update(secret).digest();
}

export function isEncryptedWebhookSecret(stored: string | null | undefined): boolean {
  return typeof stored === "string" && stored.startsWith(ENCRYPTED_WEBHOOK_SECRET_PREFIX);
}

export function webhookSecretEncryptionConfigured(): boolean {
  return encryptionKey() !== null;
}

/**
 * Nilai yang disimpan ke DB untuk sebuah secret plaintext.
 * Tanpa kunci enkripsi, mengembalikan plaintext apa adanya (perilaku lama).
 * Idempoten: nilai yang sudah terenkripsi dikembalikan apa adanya.
 */
export function encryptWebhookSecretForStorage(plain: string): string {
  if (!plain || isEncryptedWebhookSecret(plain)) return plain;
  const key = encryptionKey();
  if (!key) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENCRYPTED_WEBHOOK_SECRET_PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ciphertext.toString("base64")}`;
}

/**
 * Secret plaintext dari nilai tersimpan.
 * - Kosong/null -> "" (belum ada secret).
 * - Plaintext lama -> nilai itu sendiri.
 * - Terenkripsi -> hasil dekripsi, atau null bila kunci tidak ada/salah.
 */
export function decryptWebhookSecret(stored: string | null | undefined): string | null {
  if (!stored) return "";
  if (!isEncryptedWebhookSecret(stored)) return stored;
  const key = encryptionKey();
  if (!key) return null;
  try {
    const [, , ivB64, tagB64, dataB64] = stored.split(":");
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64!, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64!, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64!, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
