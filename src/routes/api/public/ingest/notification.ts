import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { keyHasScope, type ResolvedKeyAccess } from "@/lib/api-key-scope";

const postBodySchema = z.object({
  text: z.string().min(3).max(2000),
  source: z.string().max(60).optional().nullable(),
  app_name: z.string().max(80).optional().nullable(),
  amount: z.number().int().positive().optional().nullable(),
  reference: z.string().max(120).optional().nullable(),
  timestamp: z.number().optional().nullable(),
  device_id: z.string().max(100).optional().nullable(),
  // Telemetri perangkat untuk heartbeat/registrasi (tahap 3).
  // APK lama tidak mengirim field ini; semuanya opsional.
  device_name: z.string().max(80).optional().nullable(),
  apk_version: z.string().max(20).optional().nullable(),
  notification_permission: z.boolean().optional().nullable(),
  monitored_app_count: z.number().int().min(0).max(500).optional().nullable(),
  pending_queue_count: z.number().int().min(0).max(100000).optional().nullable(),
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
): Promise<
  | { ok: true; owner: { merchantId: string; apiKeyId: string; access: ResolvedKeyAccess } }
  | { ok: false; response: Response }
> {
  const { hashLicenseKey } = await import("@/lib/keys.server");
  const { resolveMerchantByLicenseKey, isSupabaseAdminAuthError } =
    await import("@/lib/merchant.server");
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

const DEVICE_REVOKED_ERROR =
  "Perangkat ini sudah diputuskan dari dashboard web. Sambungkan lagi dari menu Perangkat di dashboard, atau masuk dengan API key lain.";

function deviceRevokedResponse(correlationId: string, secHeaders: Record<string, string>) {
  return Response.json(
    {
      ok: false,
      saved: false,
      status: "DEVICE_REVOKED",
      device_status: "revoked",
      correlation_id: correlationId,
      error: DEVICE_REVOKED_ERROR,
    },
    { status: 403, headers: secHeaders },
  );
}

function scopeDeniedResponse(correlationId: string, secHeaders: Record<string, string>) {
  return Response.json(
    {
      ok: false,
      saved: false,
      status: "DELIVERY_FAILED",
      correlation_id: correlationId,
      error: "API key ini tidak punya izin mengirim notifikasi. Gunakan key live forwarder.",
    },
    { status: 403, headers: secHeaders },
  );
}

/** Batas per-key persisten (fallback in-memory bila migration belum jalan). */
async function checkIngestKeyRateLimit(apiKeyId: string): Promise<boolean> {
  const { checkRateLimitPersistent } = await import("@/lib/ratelimit.server");
  const result = await checkRateLimitPersistent(`ingest_key:${apiKeyId}`, 120, 60);
  return result.allowed;
}

/**
 * Sinyal perangkat (HEARTBEAT/PING/DEVICE_REGISTER/DEVICE_REVOKE)
 * dari APK, terautentikasi API key yang sama dengan ingest.
 * Heartbeat/registrasi dicatat ke tabel devices (upsert) bila
 * migration sudah dijalankan; bila belum, respons tetap ok seperti
 * jalur lama dengan device_status jujur. Perangkat yang diputuskan
 * dari dashboard ditolak 403. DEVICE_REVOKE (keluar akun di APK)
 * menghapus baris perangkat.
 */
async function handleDeviceSignal(input: {
  action: string;
  merchantId: string;
  correlationId: string;
  secHeaders: Record<string, string>;
  payload: {
    device_id?: unknown;
    device_name?: unknown;
    apk_version?: unknown;
    notification_permission?: unknown;
    monitored_app_count?: unknown;
    pending_queue_count?: unknown;
  };
}): Promise<Response> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: mData } = await supabaseAdmin
    .from("merchants")
    .select("store_name")
    .eq("id", input.merchantId)
    .maybeSingle();
  const base = {
    store_name: mData?.store_name ?? "Toko Saya",
    merchant_id: input.merchantId,
    correlation_id: input.correlationId,
    timestamp: new Date().toISOString(),
  };

  const deviceId =
    typeof input.payload.device_id === "string" ? input.payload.device_id.trim() : "";

  if (input.action === "DEVICE_REVOKE") {
    if (deviceId) {
      const { deregisterDevice } = await import("@/lib/devices.server");
      await deregisterDevice(input.merchantId, deviceId);
    }
    return Response.json(
      { ok: true, saved: true, status: "EVENT_RECEIVED", action: "device_revoke", ...base },
      { headers: input.secHeaders },
    );
  }

  // Klien lama tanpa device_id: terima seperti dulu, tidak tercatat.
  if (!deviceId) {
    return Response.json(
      {
        ok: true,
        saved: true,
        status: "EVENT_RECEIVED",
        action: input.action.toLowerCase(),
        device_status: "not_recorded",
        ...base,
      },
      { headers: input.secHeaders },
    );
  }

  const { validateHeartbeatPayload } = await import("@/lib/device-shared");
  const validation = validateHeartbeatPayload(input.payload);
  if (!validation.ok) {
    return Response.json(
      {
        ok: false,
        saved: false,
        status: "DELIVERY_FAILED",
        correlation_id: input.correlationId,
        error: validation.error,
      },
      { status: 400, headers: input.secHeaders },
    );
  }

  const { recordDeviceHeartbeat } = await import("@/lib/devices.server");
  const result = await recordDeviceHeartbeat(input.merchantId, validation.value);
  if (result.status === "revoked") {
    return deviceRevokedResponse(input.correlationId, input.secHeaders);
  }
  if (result.status === "limit_reached") {
    return Response.json(
      {
        ok: false,
        saved: false,
        status: "DEVICE_LIMIT_REACHED",
        error: result.reason,
        ...base,
      },
      { status: 403, headers: input.secHeaders },
    );
  }

  return Response.json(
    {
      ok: true,
      saved: true,
      status: "EVENT_RECEIVED",
      action: input.action.toLowerCase(),
      device_status:
        result.status === "recorded"
          ? "recorded"
          : result.reason === "migration_pending"
            ? "not_recorded_migration_pending"
            : "not_recorded",
      ...base,
    },
    { headers: input.secHeaders },
  );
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
        const { checkRateLimitPersistent } = await import("@/lib/ratelimit.server");
        const { extractClientIp } = await import("@/lib/security-helpers.server");

        const secHeaders = {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
          "Keep-Alive": "timeout=60, max=1000",
        };

        const limit = await checkRateLimitPersistent(
          `ingest_get:${extractClientIp(request)}`,
          120,
          60,
        );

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
        const deviceId =
          url.searchParams.get("device_id") || request.headers.get("x-device-id") || undefined;
        const idempotencyKey =
          url.searchParams.get("idempotency") ||
          request.headers.get("x-idempotency-key") ||
          undefined;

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
        if (owner.access.environment !== "live") {
          return scopeDeniedResponse(correlationId, secHeaders);
        }
        if (!(await checkIngestKeyRateLimit(owner.apiKeyId))) {
          return Response.json(
            { ok: false, saved: false, status: "DELIVERY_FAILED", correlation_id: correlationId, error: "Terlalu banyak permintaan. Silakan coba lagi nanti." },
            { status: 429, headers: secHeaders },
          );
        }

        const upperSource = source?.toUpperCase() ?? "";
        if (
          upperSource === "HEARTBEAT" ||
          upperSource === "PING" ||
          upperSource === "DEVICE_REGISTER" ||
          upperSource === "DEVICE_REVOKE"
        ) {
          const countParam = (name: string) => {
            const raw = url.searchParams.get(name);
            if (raw === null || raw.trim() === "") return undefined;
            const parsed = Number(raw);
            return Number.isFinite(parsed) ? parsed : Number.NaN;
          };
          const permissionParam = url.searchParams.get("notification_permission");
          if (!keyHasScope(owner.access, "device:heartbeat")) {
            return scopeDeniedResponse(correlationId, secHeaders);
          }
          if (owner.access.deviceId && deviceId && owner.access.deviceId !== deviceId) {
            return deviceRevokedResponse(correlationId, secHeaders);
          }
          return handleDeviceSignal({
            action: upperSource,
            merchantId: owner.merchantId,
            correlationId,
            secHeaders,
            payload: {
              device_id: deviceId,
              device_name: url.searchParams.get("device_name") ?? undefined,
              apk_version: url.searchParams.get("apk_version") ?? undefined,
              notification_permission:
                permissionParam === null
                  ? undefined
                  : permissionParam === "true"
                    ? true
                    : permissionParam === "false"
                      ? false
                      : permissionParam,
              monitored_app_count: countParam("monitored_app_count"),
              pending_queue_count: countParam("pending_queue_count"),
            },
          });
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

        // Perangkat yang diputuskan dari dashboard ditolak; tanpa
        // baris perangkat (jalur lama) tetap diizinkan.
        if (!keyHasScope(owner.access, "ingest:write")) {
          return scopeDeniedResponse(correlationId, secHeaders);
        }
        if (owner.access.deviceId && owner.access.deviceId !== (deviceId ?? "")) {
          return deviceRevokedResponse(correlationId, secHeaders);
        }
        const { checkDeviceAccess, touchDeviceActivity } = await import("@/lib/devices.server");
        if ((await checkDeviceAccess(owner.merchantId, deviceId, owner)) === "revoked") {
          return deviceRevokedResponse(correlationId, secHeaders);
        }

        const result = await ingestNotification(owner.merchantId, text, source?.slice(0, 60), {
          correlationId,
          deviceId,
          idempotencyKey,
        });
        if (result.saved) touchDeviceActivity(owner.merchantId, deviceId);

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
        const { checkRateLimitPersistent } = await import("@/lib/ratelimit.server");
        const { extractClientIp } = await import("@/lib/security-helpers.server");

        const secHeaders = {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
          "Keep-Alive": "timeout=60, max=1000",
        };

        const limit = await checkRateLimitPersistent(
          `ingest_post:${extractClientIp(request)}`,
          120,
          60,
        );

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
              error:
                "License key tidak ditemukan. Kirim via Authorization: Bearer <key> atau header X-License-Key.",
            },
            { status: 401, headers: secHeaders },
          );
        }

        const authResult = await resolveIngestOwner(licenseKey, correlationId, secHeaders);
        if (!authResult.ok) return authResult.response;
        const owner = authResult.owner;
        if (owner.access.environment !== "live") {
          return scopeDeniedResponse(correlationId, secHeaders);
        }
        if (!(await checkIngestKeyRateLimit(owner.apiKeyId))) {
          return Response.json(
            { ok: false, saved: false, status: "DELIVERY_FAILED", correlation_id: correlationId, error: "Terlalu banyak permintaan. Silakan coba lagi nanti." },
            { status: 429, headers: secHeaders },
          );
        }

        const deviceId = parsed.device_id || request.headers.get("x-device-id") || undefined;
        const idempotencyKey =
          parsed.idempotency_key || request.headers.get("x-idempotency-key") || undefined;

        const upperPostSource = parsed.source?.toUpperCase() ?? "";
        if (
          upperPostSource === "HEARTBEAT" ||
          upperPostSource === "PING" ||
          upperPostSource === "DEVICE_REGISTER" ||
          upperPostSource === "DEVICE_REVOKE"
        ) {
          if (!keyHasScope(owner.access, "device:heartbeat")) {
            return scopeDeniedResponse(correlationId, secHeaders);
          }
          if (owner.access.deviceId && deviceId && owner.access.deviceId !== deviceId) {
            return deviceRevokedResponse(correlationId, secHeaders);
          }
          return handleDeviceSignal({
            action: upperPostSource,
            merchantId: owner.merchantId,
            correlationId,
            secHeaders,
            payload: {
              device_id: deviceId,
              device_name: parsed.device_name ?? undefined,
              apk_version: parsed.apk_version ?? undefined,
              notification_permission: parsed.notification_permission ?? undefined,
              monitored_app_count: parsed.monitored_app_count ?? undefined,
              pending_queue_count: parsed.pending_queue_count ?? undefined,
            },
          });
        }

        // Perangkat yang diputuskan dari dashboard ditolak; tanpa
        // baris perangkat (jalur lama) tetap diizinkan. Logika
        // pencocokan pembayaran tidak berubah.
        if (!keyHasScope(owner.access, "ingest:write")) {
          return scopeDeniedResponse(correlationId, secHeaders);
        }
        if (owner.access.deviceId && owner.access.deviceId !== (deviceId ?? "")) {
          return deviceRevokedResponse(correlationId, secHeaders);
        }
        const { checkDeviceAccess, touchDeviceActivity } = await import("@/lib/devices.server");
        if ((await checkDeviceAccess(owner.merchantId, deviceId, owner)) === "revoked") {
          return deviceRevokedResponse(correlationId, secHeaders);
        }

        const result = await ingestNotification(
          owner.merchantId,
          parsed.text,
          parsed.app_name || parsed.source,
          {
            correlationId,
            deviceId,
            idempotencyKey,
            declaredAmount: parsed.amount ?? undefined,
            reference: parsed.reference ?? undefined,
          },
        );
        if (result.saved) touchDeviceActivity(owner.merchantId, deviceId);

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
