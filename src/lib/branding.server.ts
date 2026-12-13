import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { validateAndSanitizeLogoPayload, validateSafeHttpsUrl } from "@/lib/security.server";

export type CheckoutBranding = {
  logoUrl: string;
  brandColor: string;
  checkoutHeadline: string;
  paymentDescription: string;
  footerText: string;
  supportContact: string;
};

export const DEFAULT_BRANDING: CheckoutBranding = {
  logoUrl: "",
  brandColor: "#007BFF",
  checkoutHeadline: "Selesaikan Pembayaran Anda",
  paymentDescription: "Transfer nominal tepat sesuai total tagihan agar pembayaran terverifikasi otomatis.",
  footerText: "Pembayaran diproses lewat QRIS toko ini.",
  supportContact: "",
};

export const ALLOWED_IMAGE_MIMES = [
  "image/png",
  "image/jpeg",
  "image/svg+xml",
  "image/webp",
] as const;

export const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 Megabytes

/**
 * Sanitize text to prevent any HTML or JavaScript injection.
 */
export function stripHtml(input: string): string {
  if (!input) return "";
  // React meng-escape teks saat render; di sini cukup buang tag HTML
  // supaya entitas tidak tampil literal (&amp; dsb).
  return input.replace(/<[^>]*>?/gm, "").trim();
}

/**
 * Validate that color is a valid 3 or 6-digit hex string.
 */
export function isValidHexColor(color: string): boolean {
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(color.trim());
}

/**
 * Ensure the merchant-branding Supabase Storage bucket is available.
 */
export async function ensureBrandingBucket(): Promise<void> {
  try {
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    const existing = buckets?.find((b) => b.name === "merchant-branding");
    if (!existing) {
      await supabaseAdmin.storage.createBucket("merchant-branding", {
        public: true,
        fileSizeLimit: MAX_LOGO_BYTES,
        allowedMimeTypes: [...ALLOWED_IMAGE_MIMES, "application/json"],
      });
    }
  } catch (err) {
    console.warn("[Branding Bucket] Note:", err instanceof Error ? err.message : err);
  }
}

/**
 * Retrieve branding configuration for a merchant from Supabase Storage.
 */
const brandingCache = new Map<string, { at: number; value: CheckoutBranding }>();

export async function getBrandingForMerchant(merchantId: string): Promise<CheckoutBranding> {
  const cached = brandingCache.get(merchantId);
  if (cached && Date.now() - cached.at < 60_000) return cached.value;
  const value = await loadBrandingForMerchant(merchantId);
  brandingCache.set(merchantId, { at: Date.now(), value });
  return value;
}

async function loadBrandingForMerchant(merchantId: string): Promise<CheckoutBranding> {
  try {
    const { data, error } = await supabaseAdmin.storage
      .from("merchant-branding")
      .download(`configs/${merchantId}.json`);

    if (error || !data) {
      return DEFAULT_BRANDING;
    }

    const text = await data.text();
    const parsed = JSON.parse(text) as Partial<CheckoutBranding>;

    return {
      logoUrl: typeof parsed.logoUrl === "string" ? validateSafeHttpsUrl(parsed.logoUrl) : DEFAULT_BRANDING.logoUrl,
      brandColor:
        typeof parsed.brandColor === "string" && isValidHexColor(parsed.brandColor)
          ? parsed.brandColor
          : DEFAULT_BRANDING.brandColor,
      checkoutHeadline:
        typeof parsed.checkoutHeadline === "string" && parsed.checkoutHeadline.trim()
          ? stripHtml(parsed.checkoutHeadline)
          : DEFAULT_BRANDING.checkoutHeadline,
      paymentDescription:
        typeof parsed.paymentDescription === "string" && parsed.paymentDescription.trim()
          ? stripHtml(parsed.paymentDescription)
          : DEFAULT_BRANDING.paymentDescription,
      footerText:
        typeof parsed.footerText === "string" && parsed.footerText.trim()
          ? stripHtml(parsed.footerText)
          : DEFAULT_BRANDING.footerText,
      supportContact:
        typeof parsed.supportContact === "string" && parsed.supportContact.trim()
          ? stripHtml(parsed.supportContact)
          : DEFAULT_BRANDING.supportContact,
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

/**
 * Save sanitized branding configuration for a merchant into Supabase Storage.
 */
export async function saveBrandingForMerchant(
  merchantId: string,
  branding: CheckoutBranding,
): Promise<CheckoutBranding> {
  brandingCache.delete(merchantId);
  await ensureBrandingBucket();

  const sanitized: CheckoutBranding = {
    logoUrl: validateSafeHttpsUrl(branding.logoUrl || ""),
    brandColor: isValidHexColor(branding.brandColor) ? branding.brandColor : DEFAULT_BRANDING.brandColor,
    checkoutHeadline: stripHtml(branding.checkoutHeadline || DEFAULT_BRANDING.checkoutHeadline),
    paymentDescription: stripHtml(branding.paymentDescription || DEFAULT_BRANDING.paymentDescription),
    footerText: stripHtml(branding.footerText || DEFAULT_BRANDING.footerText),
    supportContact: stripHtml(branding.supportContact || DEFAULT_BRANDING.supportContact),
  };

  const fileBuffer = Buffer.from(JSON.stringify(sanitized, null, 2), "utf8");

  const { error } = await supabaseAdmin.storage
    .from("merchant-branding")
    .upload(`configs/${merchantId}.json`, fileBuffer, {
      contentType: "application/json",
      upsert: true,
    });

  if (error) {
    throw new Error(`Gagal menyimpan konfigurasi branding ke Supabase Storage: ${error.message}`);
  }

  return sanitized;
}

/**
 * Upload logo file to Supabase Storage with strict size and format validation.
 */
export async function uploadLogoToStorage(
  merchantId: string,
  base64Data: string,
  mimeType: string,
): Promise<{ publicUrl: string }> {
  await ensureBrandingBucket();

  // Validate MIME type
  if (!ALLOWED_IMAGE_MIMES.includes(mimeType as (typeof ALLOWED_IMAGE_MIMES)[number])) {
    throw new Error("Format gambar tidak didukung. Harap gunakan format PNG, JPG/JPEG, SVG, atau WebP.");
  }

  // Clean base64 string
  const cleanBase64 = base64Data.replace(/^data:image\/[a-z+]+;base64,/, "");
  const rawBuffer = Buffer.from(cleanBase64, "base64");

  // Validate size
  if (rawBuffer.length > MAX_LOGO_BYTES) {
    throw new Error("Ukuran gambar melebihi batas maksimal 2 MB.");
  }

  // Validate binary header signatures and sanitize active SVG payloads
  const imgCheck = validateAndSanitizeLogoPayload(rawBuffer, mimeType);
  if (!imgCheck.ok) {
    throw new Error(imgCheck.reason || "File gambar tidak valid.");
  }
  const buffer = imgCheck.sanitizedBuffer;

  // Derive file extension
  let ext = "png";
  if (mimeType === "image/jpeg") ext = "jpg";
  else if (mimeType === "image/svg+xml") ext = "svg";
  else if (mimeType === "image/webp") ext = "webp";

  const filePath = `logos/${merchantId}-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabaseAdmin.storage
    .from("merchant-branding")
    .upload(filePath, buffer, {
      contentType: mimeType,
      upsert: true,
    });

  if (uploadError) {
    throw new Error(`Gagal mengunggah logo ke Supabase Storage: ${uploadError.message}`);
  }

  const {
    data: { publicUrl },
  } = supabaseAdmin.storage.from("merchant-branding").getPublicUrl(filePath);

  return { publicUrl };
}
