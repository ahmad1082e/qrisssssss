import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type { CheckoutBranding } from "@/lib/branding.server";

export type PublicInvoice = {
  invoiceRef: string;
  storeName: string;
  description: string | null;
  customerName: string | null;
  amountBase: number;
  amountFinal: number;
  uniqueCode: number;
  qrPayload: string;
  status: string;
  expiresAt: string;
  paidAt: string | null;
  paidVia: string | null;
  createdAt: string;
  cancelToken?: string | null;
  branding?: CheckoutBranding | null;
};

/** Public: read-only invoice view for the payment page (rate-limited, no sensitive merchant secrets). */
export const getPublicInvoice = createServerFn({ method: "GET" })
  .validator((input: { ref: string }) =>
    z.object({ ref: z.string().min(6).max(40) }).parse(input),
  )
  .handler(async ({ data }): Promise<PublicInvoice | null> => {
    const { checkRateLimit } = await import("@/lib/ratelimit.server");
    const { createPublicInvoiceCancelToken, extractClientIp } = await import("@/lib/security.server");
    const clientIp = extractClientIp(getRequest());
    const limit = checkRateLimit(`pub_inv_read:${clientIp}`, { max: 180, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new Error("Terlalu banyak permintaan. Tunggu sebentar sebelum memuat ulang halaman.");
    }

    const { getInvoiceByRef, getMerchantById } = await import("@/lib/invoices.server");
    const { getBrandingForMerchant } = await import("@/lib/branding.server");

    const invoice = await getInvoiceByRef(data.ref.trim().toUpperCase());
    if (!invoice) return null;

    const merchant = await getMerchantById(invoice.merchant_id);
    const branding = await getBrandingForMerchant(invoice.merchant_id);
    const resolvedStatus = invoice.paid_via === "CANCELLED" ? "CANCELLED" : invoice.status;

    return {
      invoiceRef: invoice.invoice_ref,
      storeName: merchant?.store_name ?? "Toko",
      description: invoice.description,
      customerName: invoice.customer_name,
      amountBase: invoice.amount_base,
      amountFinal: invoice.amount_final,
      uniqueCode: invoice.unique_code,
      qrPayload: invoice.qr_payload,
      status: resolvedStatus,
      expiresAt: invoice.expires_at,
      paidAt: invoice.paid_at,
      paidVia: invoice.paid_via ?? null,
      createdAt: invoice.created_at,
      cancelToken:
        resolvedStatus === "PENDING"
          ? createPublicInvoiceCancelToken(invoice.id, invoice.invoice_ref, invoice.created_at)
          : null,
      branding,
    };
  });

export const cancelPublicInvoice = createServerFn({ method: "POST" })
  .validator((input: { ref: string; cancelToken?: string }) =>
    z
      .object({
        ref: z.string().min(6).max(40),
        cancelToken: z.string().min(16).max(128).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ success: boolean; status: string }> => {
    const { checkRateLimit } = await import("@/lib/ratelimit.server");
    const { extractClientIp, verifyPublicInvoiceCancelToken } = await import("@/lib/security.server");
    const clientIp = extractClientIp(getRequest());
    const limit = checkRateLimit(`pub_inv_cancel:${clientIp}`, { max: 15, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new Error("Terlalu banyak percobaan pembatalan. Silakan coba lagi nanti.");
    }

    const ref = data.ref.trim().toUpperCase();
    const { getInvoiceByRef, cancelInvoice } = await import("@/lib/invoices.server");
    const invoice = await getInvoiceByRef(ref);
    if (!invoice || invoice.status !== "PENDING" || invoice.paid_via === "CANCELLED") {
      throw new Error("Invoice tidak dapat dibatalkan atau sudah selesai/kadaluwarsa.");
    }

    const validToken = verifyPublicInvoiceCancelToken(
      data.cancelToken,
      invoice.id,
      invoice.invoice_ref,
      invoice.created_at,
    );
    if (!validToken) {
      throw new Error("Token sesi pembatalan tidak valid atau sudah kedaluwarsa. Muat ulang halaman pembayaran.");
    }

    const cancelled = await cancelInvoice(ref, invoice.merchant_id);
    if (!cancelled) {
      throw new Error("Invoice tidak dapat dibatalkan atau sudah selesai/kadaluwarsa.");
    }
    return { success: true, status: cancelled.status };
  });
