import { createServerFn } from "@tanstack/react-start";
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
  branding?: CheckoutBranding | null;
};

/** Public: read-only invoice view for the payment page (no auth, no PII beyond the buyer label). */
export const getPublicInvoice = createServerFn({ method: "GET" })
  .validator((input: { ref: string }) =>
    z.object({ ref: z.string().min(6).max(40) }).parse(input),
  )
  .handler(async ({ data }): Promise<PublicInvoice | null> => {
    const { getInvoiceByRef, getMerchantById } = await import("@/lib/invoices.server");
    const { getBrandingForMerchant } = await import("@/lib/branding.server");

    const invoice = await getInvoiceByRef(data.ref.trim().toUpperCase());
    if (!invoice) return null;

    const merchant = await getMerchantById(invoice.merchant_id);
    const branding = await getBrandingForMerchant(invoice.merchant_id);

    return {
      invoiceRef: invoice.invoice_ref,
      storeName: merchant?.store_name ?? "Toko",
      description: invoice.description,
      customerName: invoice.customer_name,
      amountBase: invoice.amount_base,
      amountFinal: invoice.amount_final,
      uniqueCode: invoice.unique_code,
      qrPayload: invoice.qr_payload,
      status: invoice.paid_via === "CANCELLED" ? "CANCELLED" : invoice.status,
      expiresAt: invoice.expires_at,
      paidAt: invoice.paid_at,
      paidVia: invoice.paid_via ?? null,
      createdAt: invoice.created_at,
      branding,
    };
  });

export const cancelPublicInvoice = createServerFn({ method: "POST" })
  .validator((input: { ref: string }) =>
    z.object({ ref: z.string().min(6).max(40) }).parse(input),
  )
  .handler(async ({ data }): Promise<{ success: boolean; status: string }> => {
    const { cancelInvoice } = await import("@/lib/invoices.server");
    const cancelled = await cancelInvoice(data.ref.trim().toUpperCase());
    if (!cancelled) {
      throw new Error("Invoice tidak dapat dibatalkan atau sudah selesai/kadaluwarsa.");
    }
    return { success: true, status: cancelled.status };
  });
