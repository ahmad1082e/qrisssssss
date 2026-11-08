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
        const { readBearerKey, hashLicenseKey } = await import("@/lib/keys.server");
        const { resolveMerchantByLicenseKey } = await import("@/lib/merchant.server");
        const { ingestNotification } = await import("@/lib/matching.server");
        const { checkRateLimit } = await import("@/lib/ratelimit.server");

        const secHeaders = {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Connection": "keep-alive",
          "Keep-Alive": "timeout=60, max=1000",
        };

        const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown-ip";
        const limit = checkRateLimit(`ingest_get:${clientIp}`, { max: 60, windowMs: 60 * 1000 });

        if (!limit.allowed) {
          return Response.json(
            { error: "Terlalu banyak permintaan. Silakan coba lagi nanti." },
            { status: 429, headers: secHeaders },
          );
        }

        const url = new URL(request.url);
        const licenseKey = (readBearerKey(request) || request.headers.get("x-license-key") || (url.searchParams.get("key") ?? "")).trim();
        const text = (url.searchParams.get("text") ?? "").trim();
        const source = url.searchParams.get("source");

        if (!licenseKey) {
          return Response.json({ error: "License key wajib diisi via Header atau Parameter key." }, { status: 401, headers: secHeaders });
        }
        const owner = await resolveMerchantByLicenseKey(hashLicenseKey(licenseKey));
        if (!owner) {
          return Response.json({ error: "License key tidak valid." }, { status: 401, headers: secHeaders });
        }
        const upperSource = source?.toUpperCase() ?? "";
        if (upperSource === "HEARTBEAT" || upperSource === "PING" || upperSource === "DEVICE_REGISTER" || upperSource === "DEVICE_REVOKE") {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: mData } = await supabaseAdmin
            .from("merchants")
            .select("store_name")
            .eq("id", owner.merchantId)
            .maybeSingle();

          return Response.json(
            {
              ok: true,
              status: "alive",
              action: upperSource.toLowerCase(),
              store_name: mData?.store_name ?? "Toko Saya",
              merchant_id: owner.merchantId,
              timestamp: new Date().toISOString(),
            },
            { headers: secHeaders },
          );
        }

        if (text.length < 3 || text.length > 2000) {
          return Response.json({ error: "Parameter text tidak valid." }, { status: 400, headers: secHeaders });
        }

        const result = await ingestNotification(owner.merchantId, text, source?.slice(0, 60));

        return Response.json(
          {
            matched: result.matched,
            invoice_ref: result.invoiceRef,
            amount: result.amount,
            message: result.reason,
          },
          { headers: secHeaders },
        );
      },

      POST: async ({ request }) => {
        const { readBearerKey, hashLicenseKey } = await import("@/lib/keys.server");
        const { resolveMerchantByLicenseKey } = await import("@/lib/merchant.server");
        const { ingestNotification } = await import("@/lib/matching.server");
        const { checkRateLimit } = await import("@/lib/ratelimit.server");

        const secHeaders = {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Connection": "keep-alive",
          "Keep-Alive": "timeout=60, max=1000",
        };

        const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown-ip";
        const limit = checkRateLimit(`ingest_post:${clientIp}`, { max: 60, windowMs: 60 * 1000 });

        if (!limit.allowed) {
          return Response.json(
            { error: "Terlalu banyak permintaan. Silakan coba lagi nanti." },
            { status: 429, headers: secHeaders },
          );
        }

        const url = new URL(request.url);
        const licenseKey = (
          readBearerKey(request) ||
          request.headers.get("x-license-key") ||
          (url.searchParams.get("key") ?? "")
        ).trim();
        if (!licenseKey) {
          return Response.json({ error: "License key tidak ada." }, { status: 401, headers: secHeaders });
        }

        const owner = await resolveMerchantByLicenseKey(hashLicenseKey(licenseKey));
        if (!owner) {
          return Response.json({ error: "License key tidak valid." }, { status: 401, headers: secHeaders });
        }

        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Body harus berisi field text." }, { status: 400, headers: secHeaders });
        }

        const upperPostSource = parsed.source?.toUpperCase() ?? "";
        if (upperPostSource === "HEARTBEAT" || upperPostSource === "PING" || upperPostSource === "DEVICE_REGISTER" || upperPostSource === "DEVICE_REVOKE") {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: mData } = await supabaseAdmin
            .from("merchants")
            .select("store_name")
            .eq("id", owner.merchantId)
            .maybeSingle();

          return Response.json(
            {
              ok: true,
              status: "alive",
              action: upperPostSource.toLowerCase(),
              store_name: mData?.store_name ?? "Toko Saya",
              merchant_id: owner.merchantId,
              timestamp: new Date().toISOString(),
            },
            { headers: secHeaders },
          );
        }

        const result = await ingestNotification(owner.merchantId, parsed.text, parsed.source);

        return Response.json(
          {
            matched: result.matched,
            invoice_ref: result.invoiceRef,
            amount: result.amount,
            message: result.reason,
          },
          { status: 200, headers: secHeaders },
        );
      },
    },
  },
});
