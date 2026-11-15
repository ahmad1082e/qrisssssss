import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const postBodySchema = z.object({
  text: z.string().min(3).max(2000),
  source: z.string().max(60).optional().nullable(),
  app_name: z.string().max(80).optional().nullable(),
  amount: z.number().int().positive().optional().nullable(),
  reference: z.string().max(120).optional().nullable(),
  timestamp: z.number().optional().nullable(),
  device_id: z.string().max(100).optional().nullable(),
  correlation_id: z.string().max(100).optional().nullable(),
  idempotency_key: z.string().max(100).optional().nullable(),
  battery: z.number().optional().nullable(),
  charging: z.boolean().optional().nullable(),
  network: z.string().optional().nullable(),
  key: z.string().optional().nullable(),
  license_key: z.string().optional().nullable(),
});

async function resolveIngestOwner(
  licenseKey: string,
  correlationId: string,
  secHeaders: Record<string, string>,
): Promise<{ ok: true; owner: { merchantId: string; apiKeyId: string } } | { ok: false; response: Response }> {
  const { hashLicenseKey } = await import("@/lib/keys.server");
  const { resolveMerchantByLicenseKey, isSupabaseAdminAuthError } = await import("@/lib/merchant.server");
  try {
    const owner = await resolveMerchantByLicenseKey(hashLicenseKey(licenseKey));
    if (!owner) {
      return {
        ok: false,
        response: Response.json(
          {
            ok: false,
            saved: false,
            status: "DELIVERY_FAILED",
            correlation_id: correlationId,
            error: "License key tidak valid atau merchant dinonaktifkan.",
          },
          { status: 401, headers: secHeaders },
        ),
      };
    }
    return { ok: true, owner };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Kesalahan database server.";
    console.error("[ingest] resolve owner failed:", msg);
    return {
      ok: false,
      response: Response.json(
        {
          ok: false,
          saved: false,
          status: "DELIVERY_FAILED",
          correlation_id: correlationId,
          error: isSupabaseAdminAuthError(err)
            ? "Konfigurasi SUPABASE_SERVICE_ROLE_KEY server bermasalah. Periksa env di Vercel."
            : "Terjadi kesalahan server saat memverifikasi license key.",
        },
        { status: 500, headers: secHeaders },
      ),
    };
  }
}

export const Route = createFileRoute("/api/public/ingest/notification")({
  server: {
    handlers: {
      /**
       * GET variant for simple forwarders (MacroDroid "Webhook (URL)", IFTTT, older forwarders)
       * that cannot send headers or a JSON body.
       * Retained for full backwards compatibility.
       */
      GET: async ({ request }) => {
        const { readBearerKey } = await import("@/lib/keys.server");
        const { ingestNotification } = await import("@/lib/matching.server");
        const { checkRateLimit } = await import("@/lib/ratelimit.server");

        const secHeaders = {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
          "Connection": "keep-alive",
          "Keep-Alive": "timeout=60, max=1000",
        };

        const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown-ip";
        const limit = checkRateLimit(`ingest_get:${clientIp}`, { max: 120, windowMs: 60 * 1000 });

        if (!limit.allowed) {
          return Response.json(
            {
              ok: false,
              saved: false,
              status: "DELIVERY_FAILED",
              error: "Terlalu banyak permintaan. Silakan coba lagi nanti.",
            },
            { status: 429, headers: secHeaders },
          );
        }

        const url = new URL(request.url);
        const correlationId =
          request.headers.get("x-correlation-id") ||
          url.searchParams.get("correlation_id") ||
          `corr_get_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

        const licenseKey = (
          readBearerKey(request) ||
          request.headers.get("x-license-key") ||
          request.headers.get("x-api-key") ||
          (url.searchParams.get("key") ?? "")
        ).trim();

        const text = (url.searchParams.get("text") ?? "").trim();
        const source = url.searchParams.get("source");
        const deviceId = url.searchParams.get("device_id") || request.headers.get("x-device-id") || undefined;
        const idempotencyKey = url.searchParams.get("idempotency") || request.headers.get("x-idempotency-key") || undefined;

        if (!licenseKey) {
          return Response.json(
            {
              ok: false,
              saved: false,
              status: "DELIVERY_FAILED",
              correlation_id: correlationId,
              error: "License key wajib diisi via Header atau Parameter key.",
            },
            { status: 401, headers: secHeaders },
          );
        }

        const authResult = await resolveIngestOwner(licenseKey, correlationId, secHeaders);
        if (!authResult.ok) return authResult.response;
        const owner = authResult.owner;

        const upperSource = source?.toUpperCase() ?? "";
        if (
          upperSource === "HEARTBEAT" ||
          upperSource === "PING" ||
          upperSource === "DEVICE_REGISTER" ||
          upperSource === "DEVICE_REVOKE"
        ) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: mData } = await supabaseAdmin
            .from("merchants")
            .select("store_name")
            .eq("id", owner.merchantId)
            .maybeSingle();

          return Response.json(
            {
              ok: true,
              saved: true,
              status: "EVENT_RECEIVED",
              action: upperSource.toLowerCase(),
              store_name: mData?.store_name ?? "Toko Saya",
              merchant_id: owner.merchantId,
              correlation_id: correlationId,
              timestamp: new Date().toISOString(),
            },
            { headers: secHeaders },
          );
        }

        if (text.length < 3 || text.length > 2000) {
          return Response.json(
            {
              ok: false,
              saved: false,
              status: "DELIVERY_FAILED",
              correlation_id: correlationId,
              error: "Parameter text tidak valid (panjang minimal 3 dan maksimal 2000 karakter).",
            },
            { status: 400, headers: secHeaders },
          );
        }

        const result = await ingestNotification(owner.merchantId, text, source?.slice(0, 60), {
          correlationId,
          deviceId,
          idempotencyKey,
        });

        const httpStatus = result.status === "DELIVERY_FAILED" ? 500 : 200;
        return Response.json(
          {
            ok: result.ok,
            saved: result.saved,
            status: result.status,
            matched: result.matched,
            invoice_ref: result.invoiceRef,
            amount: result.amount,
            event_id: result.eventId,
            correlation_id: result.correlationId,
            message: result.reason,
          },
          { status: httpStatus, headers: secHeaders },
        );
      },

      /**
       * Modern POST variant with JSON body & Bearer Authentication.
       * Standard endpoint for FALYZX Gateway Android Forwarder 2.2+.
       */
      POST: async ({ request }) => {
        const { readBearerKey } = await import("@/lib/keys.server");
        const { ingestNotification } = await import("@/lib/matching.server");
        const { checkRateLimit } = await import("@/lib/ratelimit.server");

        const secHeaders = {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
          "Connection": "keep-alive",
          "Keep-Alive": "timeout=60, max=1000",
        };

        const clientIp = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown-ip";
        const limit = checkRateLimit(`ingest_post:${clientIp}`, { max: 120, windowMs: 60 * 1000 });

        if (!limit.allowed) {
          return Response.json(
            {
              ok: false,
              saved: false,
              status: "DELIVERY_FAILED",
              error: "Terlalu banyak permintaan. Silakan coba lagi nanti.",
            },
            { status: 429, headers: secHeaders },
          );
        }

        let rawBody: unknown;
        try {
          rawBody = await request.json();
        } catch {
          return Response.json(
            {
              ok: false,
              saved: false,
              status: "DELIVERY_FAILED",
              error: "Format request body harus berupa JSON valid.",
            },
            { status: 400, headers: secHeaders },
          );
        }

        let parsed: z.infer<typeof postBodySchema>;
        try {
          parsed = postBodySchema.parse(rawBody);
        } catch (zodErr) {
          return Response.json(
            {
              ok: false,
              saved: false,
              status: "DELIVERY_FAILED",
              error: "Field 'text' wajib berupa string antara 3 dan 2000 karakter.",
            },
            { status: 400, headers: secHeaders },
          );
        }

        const url = new URL(request.url);
        const correlationId =
          parsed.correlation_id ||
          request.headers.get("x-correlation-id") ||
          request.headers.get("x-idempotency-key") ||
          `corr_post_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

        const licenseKey = (
          readBearerKey(request) ||
          request.headers.get("x-license-key") ||
          request.headers.get("x-api-key") ||
          parsed.license_key ||
          parsed.key ||
          (url.searchParams.get("key") ?? "")
        ).trim();

        if (!licenseKey) {
          return Response.json(
            {
              ok: false,
              saved: false,
              status: "DELIVERY_FAILED",
              correlation_id: correlationId,
              error: "License key tidak ditemukan. Kirim via Authorization: Bearer <key> atau header X-License-Key.",
            },
            { status: 401, headers: secHeaders },
          );
        }

        const authResult = await resolveIngestOwner(licenseKey, correlationId, secHeaders);
        if (!authResult.ok) return authResult.response;
        const owner = authResult.owner;

        const upperPostSource = parsed.source?.toUpperCase() ?? "";
        if (
          upperPostSource === "HEARTBEAT" ||
          upperPostSource === "PING" ||
          upperPostSource === "DEVICE_REGISTER" ||
          upperPostSource === "DEVICE_REVOKE"
        ) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: mData } = await supabaseAdmin
            .from("merchants")
            .select("store_name")
            .eq("id", owner.merchantId)
            .maybeSingle();

          return Response.json(
            {
              ok: true,
              saved: true,
              status: "EVENT_RECEIVED",
              action: upperPostSource.toLowerCase(),
              store_name: mData?.store_name ?? "Toko Saya",
              merchant_id: owner.merchantId,
              correlation_id: correlationId,
              timestamp: new Date().toISOString(),
            },
            { headers: secHeaders },
          );
        }

        const deviceId = parsed.device_id || request.headers.get("x-device-id") || undefined;
        const idempotencyKey = parsed.idempotency_key || request.headers.get("x-idempotency-key") || undefined;

        const result = await ingestNotification(owner.merchantId, parsed.text, parsed.app_name || parsed.source, {
          correlationId,
          deviceId,
          idempotencyKey,
          declaredAmount: parsed.amount ?? undefined,
          reference: parsed.reference ?? undefined,
        });

        const httpStatus = result.status === "DELIVERY_FAILED" ? 500 : 200;
        return Response.json(
          {
            ok: result.ok,
            saved: result.saved,
            status: result.status,
            matched: result.matched,
            invoice_ref: result.invoiceRef,
            amount: result.amount,
            event_id: result.eventId,
            correlation_id: result.correlationId,
            message: result.reason,
          },
          { status: httpStatus, headers: secHeaders },
        );
      },
    },
  },
});
