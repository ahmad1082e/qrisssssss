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
        if (!owner) return Response.json({ error: "API key tidak valid." }, { status: 401 });

        const url = new URL(request.url);
        const origin = url.origin;
        const ref = url.searchParams.get("invoice_ref") || url.searchParams.get("invoice_id");
        const amountParam = url.searchParams.get("amount");
        const action = url.searchParams.get("action");

        // 1. Balance check
        if (action === "balance" || url.searchParams.has("balance")) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data } = await supabaseAdmin
            .from("invoices")
            .select("amount_final")
            .eq("merchant_id", owner.merchantId)
            .eq("status", "PAID");
          const total = (data ?? []).reduce((acc, row) => acc + (row.amount_final || 0), 0);
          return Response.json({ balance: total });
        }

        // Cancel invoice via GET ?action=cancel&invoice_id=...
        if ((action === "cancel" || url.searchParams.get("action") === "batal") && ref) {
          const { cancelInvoice } = await import("@/lib/invoices.server");
          const cancelled = await cancelInvoice(ref.trim().toUpperCase(), owner.merchantId);
          if (!cancelled) {
            return Response.json(
              { error: "Invoice tidak dapat dibatalkan atau sudah selesai/kadaluwarsa." },
              { status: 400 },
            );
          }
          return Response.json({
            success: true,
            message: "Invoice berhasil dibatalkan.",
            invoice_id: cancelled.invoice_ref,
            status: "cancelled",
          });
        }

        // 2. Create invoice via GET (Cloud Pay style)
        if (amountParam) {
          const parsedAmount = parseInt(amountParam, 10);
          if (isNaN(parsedAmount) || parsedAmount < 100 || parsedAmount > 500_000_000) {
            return Response.json({ error: "Field amount wajib berupa angka valid." }, { status: 400 });
          }

          const { getMerchantById, createInvoice, notifyPendingInvoice } = await import("@/lib/invoices.server");
          const merchant = await getMerchantById(owner.merchantId);
          if (!merchant) return Response.json({ error: "Merchant tidak ditemukan." }, { status: 404 });

          try {
            const invoice = await createInvoice(merchant, {
              amountBase: parsedAmount,
              description: url.searchParams.get("description") ?? null,
              customerName: url.searchParams.get("customer_name") ?? null,
              externalId: url.searchParams.get("external_id") ?? null,
            });
            await notifyPendingInvoice(merchant, invoice);

            return Response.json({
              success: true,
              invoice_id: invoice.invoice_ref,
              invoice_ref: invoice.invoice_ref,
              amount: invoice.amount_base,
              fee: invoice.unique_code,
              total: invoice.amount_final,
              status: invoice.status.toLowerCase(),
              qris_image: `${origin}/pay/${invoice.invoice_ref}`,
              pay_url: `${origin}/pay/${invoice.invoice_ref}`,
              expired_at: invoice.expires_at,
            });
          } catch (error) {
            return Response.json(
              { error: error instanceof Error ? error.message : "Gagal membuat invoice." },
              { status: 400 },
            );
          }
        }

        // 3. Status check via invoice_ref or invoice_id
        if (!ref) {
          return Response.json(
            { error: "Parameter invoice_id atau invoice_ref wajib diisi." },
            { status: 400 },
          );
        }

        const { getInvoiceByRef } = await import("@/lib/invoices.server");
        const invoice = await getInvoiceByRef(ref.trim().toUpperCase());

        if (!invoice || invoice.merchant_id !== owner.merchantId) {
          return Response.json({ error: "Invoice tidak ditemukan." }, { status: 404 });
        }

        return Response.json(
          {
            invoice_id: invoice.invoice_ref,
            invoice_ref: invoice.invoice_ref,
            external_id: invoice.external_id,
            amount: invoice.amount_base,
            fee: invoice.unique_code,
            total: invoice.amount_final,
            status: invoice.status.toLowerCase(),
            paid_at: invoice.paid_at,
            paid_via: invoice.paid_via,
            qris_image: `${origin}/pay/${invoice.invoice_ref}`,
            pay_url: `${origin}/pay/${invoice.invoice_ref}`,
            expired_at: invoice.expires_at,
            created_at: invoice.created_at,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
              "Pragma": "no-cache",
              "Expires": "0",
            },
          },
        );
      },
    },
  },
});
