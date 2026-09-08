import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const createSchema = z.object({
  amount: z.number().int().min(100).max(500_000_000),
  description: z.string().max(160).optional().nullable(),
  customer_name: z.string().max(80).optional().nullable(),
  external_id: z.string().max(80).optional().nullable(),
});

async function authenticate(request: Request) {
  const { readBearerKey, hashLicenseKey } = await import("@/lib/keys.server");
  const { resolveMerchantByLicenseKey } = await import("@/lib/merchant.server");
  const licenseKey = readBearerKey(request);
  if (!licenseKey) return null;
  return resolveMerchantByLicenseKey(hashLicenseKey(licenseKey));
}

export const Route = createFileRoute("/api/public/invoices")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const owner = await authenticate(request);
        if (!owner) return Response.json({ error: "License key tidak valid." }, { status: 401 });

        let body: z.infer<typeof createSchema>;
        try {
          body = createSchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Field amount wajib berupa angka." }, { status: 400 });
        }

        const { getMerchantById, createInvoice, notifyPendingInvoice } = await import(
          "@/lib/invoices.server"
        );
        const merchant = await getMerchantById(owner.merchantId);
        if (!merchant) return Response.json({ error: "Merchant tidak ditemukan." }, { status: 404 });

        try {
          const invoice = await createInvoice(merchant, {
            amountBase: body.amount,
            description: body.description ?? null,
            customerName: body.customer_name ?? null,
            externalId: body.external_id ?? null,
          });
          await notifyPendingInvoice(merchant, invoice);

          const origin = new URL(request.url).origin;
          return Response.json(
            {
              invoice_ref: invoice.invoice_ref,
              amount: invoice.amount_final,
              amount_base: invoice.amount_base,
              unique_code: invoice.unique_code,
              qr_payload: invoice.qr_payload,
              status: invoice.status,
              expires_at: invoice.expires_at,
              pay_url: `${origin}/pay/${invoice.invoice_ref}`,
            },
            { status: 201 },
          );
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : "Gagal membuat invoice." },
            { status: 400 },
          );
        }
      },
      GET: async ({ request }) => {
        const owner = await authenticate(request);
        if (!owner) return Response.json({ error: "License key tidak valid." }, { status: 401 });

        const ref = new URL(request.url).searchParams.get("invoice_ref");
        if (!ref) return Response.json({ error: "Parameter invoice_ref wajib." }, { status: 400 });

        const { getInvoiceByRef } = await import("@/lib/invoices.server");
        const invoice = await getInvoiceByRef(ref.trim().toUpperCase());

        if (!invoice || invoice.merchant_id !== owner.merchantId) {
          return Response.json({ error: "Invoice tidak ditemukan." }, { status: 404 });
        }

        return Response.json({
          invoice_ref: invoice.invoice_ref,
          external_id: invoice.external_id,
          amount: invoice.amount_final,
          status: invoice.status,
          paid_at: invoice.paid_at,
          paid_via: invoice.paid_via,
          expires_at: invoice.expires_at,
        });
      },
    },
  },
});
