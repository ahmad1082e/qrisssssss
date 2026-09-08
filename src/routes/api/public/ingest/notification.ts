import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  text: z.string().min(3).max(2000),
  source: z.string().max(60).optional().nullable(),
});

export const Route = createFileRoute("/api/public/ingest/notification")({
  server: {
    handlers: {
      /**
       * GET variant for simple forwarders (MacroDroid "Webhook (URL)", IFTTT, etc.)
       * that cannot send headers or a JSON body.
       * /api/public/ingest/notification?key=<license>&text=<notif>&source=DANA
       */
      GET: async ({ request }) => {
        const { hashLicenseKey } = await import("@/lib/keys.server");
        const { resolveMerchantByLicenseKey } = await import("@/lib/merchant.server");
        const { ingestNotification } = await import("@/lib/matching.server");

        const url = new URL(request.url);
        const licenseKey = (url.searchParams.get("key") ?? "").trim();
        const text = (url.searchParams.get("text") ?? "").trim();
        const source = url.searchParams.get("source");

        if (!licenseKey) {
          return Response.json({ error: "Parameter key wajib diisi." }, { status: 401 });
        }
        const owner = await resolveMerchantByLicenseKey(hashLicenseKey(licenseKey));
        if (!owner) {
          return Response.json({ error: "License key tidak valid." }, { status: 401 });
        }
        if (text.length < 3 || text.length > 2000) {
          return Response.json({ error: "Parameter text tidak valid." }, { status: 400 });
        }

        const result = await ingestNotification(owner.merchantId, text, source?.slice(0, 60));

        return Response.json({
          matched: result.matched,
          invoice_ref: result.invoiceRef,
          amount: result.amount,
          message: result.reason,
        });
      },

      POST: async ({ request }) => {

        const { readBearerKey, hashLicenseKey } = await import("@/lib/keys.server");
        const { resolveMerchantByLicenseKey } = await import("@/lib/merchant.server");
        const { ingestNotification } = await import("@/lib/matching.server");

        const licenseKey = readBearerKey(request);
        if (!licenseKey) {
          return Response.json({ error: "License key tidak ada." }, { status: 401 });
        }

        const owner = await resolveMerchantByLicenseKey(hashLicenseKey(licenseKey));
        if (!owner) {
          return Response.json({ error: "License key tidak valid." }, { status: 401 });
        }

        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Body harus berisi field text." }, { status: 400 });
        }

        const result = await ingestNotification(owner.merchantId, parsed.text, parsed.source);

        return Response.json(
          {
            matched: result.matched,
            invoice_ref: result.invoiceRef,
            amount: result.amount,
            message: result.reason,
          },
          { status: 200 },
        );
      },
    },
  },
});
