import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { checkRateLimitPersistent } from "@/lib/ratelimit.server";
import { API_RATE_LIMITS } from "@/lib/developer-shared";
import {
  invoiceEnvironment,
  keyCanAccessInvoice,
  keyHasScope,
  type ApiKeyScope,
  type ResolvedKeyAccess,
} from "@/lib/api-key-scope";
import { extractClientIp } from "@/lib/security-helpers.server";

const createSchema = z.object({
  amount: z.number().int().min(100).max(500_000_000),
  description: z.string().max(160).optional().nullable(),
  customer_name: z.string().max(80).optional().nullable(),
  external_id: z.string().max(80).optional().nullable(),
});

const cancelSchema = z.object({
  action: z.enum(["cancel", "batal"]),
  invoice_id: z.string().trim().min(1).optional(),
  invoice_ref: z.string().trim().min(1).optional(),
});

async function authenticate(
  request: Request,
): Promise<
  | {
      ok: true;
      owner: {
        merchantId: string;
        apiKeyId: string;
        isSandbox: boolean;
        access: ResolvedKeyAccess;
      };
    }
  | { ok: false; response: Response }
> {
  const { readBearerKey, hashLicenseKey } = await import("@/lib/keys.server");
  const { resolveMerchantByLicenseKey, isSupabaseAdminAuthError } =
    await import("@/lib/merchant.server");
  const baseHeaders = { "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" };
  const licenseKey = readBearerKey(request);
  if (!licenseKey) {
    return {
      ok: false,
      response: Response.json(
        { error: "API key tidak valid." },
        { status: 401, headers: baseHeaders },
      ),
    };
  }
  try {
    const resolved = await resolveMerchantByLicenseKey(hashLicenseKey(licenseKey));
    if (!resolved) {
      return {
        ok: false,
        response: Response.json(
          { error: "API key tidak valid." },
          { status: 401, headers: baseHeaders },
        ),
      };
    }
    // Environment/scope dari baris key di server, bukan prefix teks key.
    return {
      ok: true,
      owner: { ...resolved, isSandbox: resolved.access.environment === "sandbox" },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Kesalahan database server.";
    console.error("[invoices] auth error:", msg);
    return {
      ok: false,
      response: Response.json(
        { error: "Terjadi kesalahan internal pada server API." },
        { status: 500, headers: baseHeaders },
      ),
    };
  }
}

function buildHeaders(
  rateLimit: { limit: number; remaining: number; resetSeconds: number },
  isSandbox: boolean,
  extra?: Record<string, string>,
): HeadersInit {
  return {
    "X-RateLimit-Limit": String(rateLimit.limit),
    "X-RateLimit-Remaining": String(rateLimit.remaining),
    "X-RateLimit-Reset": String(rateLimit.resetSeconds),
    "X-Environment": isSandbox ? "sandbox" : "live",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    ...(extra ?? {}),
  };
}

function getClientIp(request: Request): string {
  return extractClientIp(request);
}

function scopeDenied(
  rateLimit: { limit: number; remaining: number; resetSeconds: number },
  isSandbox: boolean,
): Response {
  return Response.json(
    { error: "API key ini tidak punya izin untuk tindakan tersebut." },
    { status: 403, headers: buildHeaders(rateLimit, isSandbox) },
  );
}

export function requireScope(
  access: ResolvedKeyAccess,
  scope: ApiKeyScope,
): boolean {
  return keyHasScope(access, scope);
}

export const Route = createFileRoute("/api/public/invoices")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ipLimit = await checkRateLimitPersistent(
          `inv_post_ip:${getClientIp(request)}`,
          API_RATE_LIMITS.ipPostPerMinute,
          API_RATE_LIMITS.windowSeconds,
        );
        if (!ipLimit.allowed) {
          return Response.json(
            { error: "Terlalu banyak permintaan dari IP ini." },
            {
              status: 429,
              headers: {
                "Retry-After": String(ipLimit.resetSeconds),
                "Referrer-Policy": "no-referrer",
              },
            },
          );
        }

        const authRes = await authenticate(request);
        if (!authRes.ok) {
          return authRes.response;
        }
        const owner = authRes.owner;

        // Rate limiting check
        const limitMax = owner.isSandbox
          ? API_RATE_LIMITS.sandboxPerMinute
          : API_RATE_LIMITS.livePerMinute;
        const rateLimit = await checkRateLimitPersistent(
          owner.apiKeyId,
          limitMax,
          API_RATE_LIMITS.windowSeconds,
        );
        if (!rateLimit.allowed) {
          return Response.json(
            {
              error: "Terlalu banyak permintaan (Rate limit exceeded). Silakan coba lagi.",
              limit: rateLimit.limit,
              retry_after_seconds: rateLimit.resetSeconds,
            },
            {
              status: 429,
              headers: {
                "Retry-After": String(rateLimit.resetSeconds),
                "X-RateLimit-Limit": String(rateLimit.limit),
                "X-RateLimit-Remaining": "0",
                "X-RateLimit-Reset": String(rateLimit.resetSeconds),
              },
            },
          );
        }

        let rawBody: unknown;
        try {
          rawBody = await request.json();
        } catch {
          return Response.json(
            { error: "Body JSON tidak valid." },
            { status: 400, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }

        const rawObj =
          rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)
            ? (rawBody as Record<string, unknown>)
            : null;

        if (rawObj && (rawObj["action"] === "cancel" || rawObj["action"] === "batal")) {
          if (!keyHasScope(owner.access, "invoices:cancel")) {
            return scopeDenied(rateLimit, owner.isSandbox);
          }
          const parsedCancel = cancelSchema.safeParse(rawObj);
          const ref = parsedCancel.success
            ? parsedCancel.data.invoice_ref || parsedCancel.data.invoice_id
            : undefined;
          if (!ref) {
            return Response.json(
              { error: "Parameter invoice_id atau invoice_ref wajib diisi." },
              { status: 400, headers: buildHeaders(rateLimit, owner.isSandbox) },
            );
          }

          const { cancelInvoice, getInvoiceEnvironmentRow } =
            await import("@/lib/invoices.server");
          const refUpper = ref.trim().toUpperCase();
          const envRow = await getInvoiceEnvironmentRow(refUpper, owner.merchantId).catch(
            () => null,
          );
          if (!envRow || !keyCanAccessInvoice(owner.access, envRow)) {
            return Response.json(
              { error: "Invoice tidak ditemukan." },
              { status: 404, headers: buildHeaders(rateLimit, owner.isSandbox) },
            );
          }
          const cancelled = await cancelInvoice(refUpper, owner.merchantId);
          if (!cancelled) {
            return Response.json(
              { error: "Invoice tidak dapat dibatalkan atau sudah selesai/kadaluwarsa." },
              { status: 400, headers: buildHeaders(rateLimit, owner.isSandbox) },
            );
          }
          return Response.json(
            {
              success: true,
              message: "Invoice berhasil dibatalkan.",
              invoice_id: cancelled.invoice_ref,
              invoice_ref: cancelled.invoice_ref,
              status: "cancelled",
            },
            { headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }

        if (!keyHasScope(owner.access, "invoices:create")) {
          return scopeDenied(rateLimit, owner.isSandbox);
        }
        let body: z.infer<typeof createSchema>;
        try {
          body = createSchema.parse(rawBody);
        } catch {
          return Response.json(
            { error: "Field amount wajib berupa angka valid." },
            { status: 400, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }

        // Idempotency check untuk pembuatan invoice (POST)
        const idempHeaderRaw =
          request.headers.get("Idempotency-Key") || request.headers.get("x-idempotency-key");
        let scopeKey: string | null = null;
        let bodyFingerprint: string | null = null;

        if (idempHeaderRaw) {
          const {
            validateInvoiceIdempotencyKey,
            buildInvoiceScopeKey,
            computeInvoiceBodyFingerprint,
            getCachedInvoiceResponse,
          } = await import("@/lib/invoice-idempotency");

          const validatedKey = validateInvoiceIdempotencyKey(idempHeaderRaw);
          if (!validatedKey) {
            return Response.json(
              {
                error:
                  "Idempotency-Key tidak valid. Panjang harus 8-128 karakter dan hanya boleh berisi huruf, angka, titik, underscore, titik dua, atau dash.",
              },
              { status: 400, headers: buildHeaders(rateLimit, owner.isSandbox) },
            );
          }

          scopeKey = buildInvoiceScopeKey(
            owner.merchantId,
            owner.access.environment,
            validatedKey,
          );
          bodyFingerprint = computeInvoiceBodyFingerprint({
            amount: body.amount,
            description: body.description ?? null,
            customer_name: body.customer_name ?? null,
            external_id: body.external_id ?? null,
          });

          const cached = getCachedInvoiceResponse(scopeKey);
          if (cached) {
            if (cached.fingerprint !== bodyFingerprint) {
              return Response.json(
                {
                  error:
                    "Idempotency-Key tersebut sudah digunakan sebelumnya untuk permintaan dengan payload (amount/deskripsi/external_id) yang berbeda.",
                },
                { status: 409, headers: buildHeaders(rateLimit, owner.isSandbox) },
              );
            }
            // Replay sukses dari cache in-memory (tanpa potong kuota, tanpa buat tagihan baru)
            const replayPayload = {
              ...cached.responsePayload,
              idempotent_replay: true,
            };
            return Response.json(replayPayload, {
              status: 200,
              headers: buildHeaders(rateLimit, owner.isSandbox),
            });
          }
        }

        // Kuota paket: hanya pembuatan tagihan live, dan hanya untuk
        // paket yang sudah ditetapkan (lihat subscription-shared).
        // Pembatalan dan pembacaan tidak pernah diblokir kuota.
        if (!owner.isSandbox) {
          const { checkApiQuotaForMerchant } = await import("@/lib/subscription.server");
          const quota = await checkApiQuotaForMerchant(owner.merchantId);
          if (!quota.allowed) {
            return Response.json(
              { error: quota.reason, code: "API_QUOTA_EXCEEDED" },
              { status: 429, headers: buildHeaders(rateLimit, owner.isSandbox) },
            );
          }
        }

        const { getMerchantById, createInvoice, notifyPendingInvoice } =
          await import("@/lib/invoices.server");
        const merchant = await getMerchantById(owner.merchantId);
        if (!merchant) {
          return Response.json(
            { error: "Merchant tidak ditemukan." },
            { status: 404, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }

        try {
          // Environment dari key di server; marker teks input dibersihkan
          // atau ditandai server di createInvoice, tidak dipercaya.
          const invoice = await createInvoice(merchant, {
            amountBase: body.amount,
            description: body.description ?? null,
            customerName: body.customer_name ?? null,
            externalId: body.external_id ?? null,
            environment: owner.access.environment,
          });
          await notifyPendingInvoice(merchant, invoice);

          const origin = new URL(request.url).origin;
          const responsePayload = {
            invoice_ref: invoice.invoice_ref,
            amount: invoice.amount_final,
            amount_base: invoice.amount_base,
            unique_code: invoice.unique_code,
            qr_payload: invoice.qr_payload,
            status: invoice.status,
            environment: owner.isSandbox ? "sandbox" : "live",
            expires_at: invoice.expires_at,
            pay_url: `${origin}/pay/${invoice.invoice_ref}`,
          };

          if (scopeKey && bodyFingerprint) {
            const { storeInvoiceResponse } = await import("@/lib/invoice-idempotency");
            storeInvoiceResponse(scopeKey, bodyFingerprint, responsePayload);
          }

          return Response.json(responsePayload, {
            status: 201,
            headers: buildHeaders(rateLimit, owner.isSandbox),
          });
        } catch (error) {
          return Response.json(
            {
              error:
                error instanceof Error && !/supabase|postgres|relation|column/i.test(error.message)
                  ? error.message
                  : "Gagal membuat invoice. Coba lagi sebentar.",
            },
            { status: 400, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }
      },

      GET: async ({ request }) => {
        const ipLimit = await checkRateLimitPersistent(
          `inv_get_ip:${getClientIp(request)}`,
          API_RATE_LIMITS.ipGetPerMinute,
          API_RATE_LIMITS.windowSeconds,
        );
        if (!ipLimit.allowed) {
          return Response.json(
            { error: "Terlalu banyak permintaan dari IP ini." },
            {
              status: 429,
              headers: {
                "Retry-After": String(ipLimit.resetSeconds),
                "Referrer-Policy": "no-referrer",
              },
            },
          );
        }

        const authRes = await authenticate(request);
        if (!authRes.ok) {
          return authRes.response;
        }
        const owner = authRes.owner;

        // Rate limiting check
        const limitMax = owner.isSandbox
          ? API_RATE_LIMITS.sandboxPerMinute
          : API_RATE_LIMITS.livePerMinute;
        const rateLimit = await checkRateLimitPersistent(
          owner.apiKeyId,
          limitMax,
          API_RATE_LIMITS.windowSeconds,
        );
        if (!rateLimit.allowed) {
          return Response.json(
            {
              error: "Terlalu banyak permintaan (Rate limit exceeded).",
              limit: rateLimit.limit,
              retry_after_seconds: rateLimit.resetSeconds,
            },
            {
              status: 429,
              headers: {
                "Retry-After": String(rateLimit.resetSeconds),
                "X-RateLimit-Limit": String(rateLimit.limit),
                "X-RateLimit-Remaining": "0",
                "X-RateLimit-Reset": String(rateLimit.resetSeconds),
              },
            },
          );
        }

        const url = new URL(request.url);
        const origin = url.origin;
        const ref = url.searchParams.get("invoice_ref") || url.searchParams.get("invoice_id");
        const amountParam = url.searchParams.get("amount");
        const action = url.searchParams.get("action");

        // 1. Balance check (hanya action=balance yang eksplisit)
        if (action === "balance") {
          if (!keyHasScope(owner.access, "balance:read")) {
            return scopeDenied(rateLimit, owner.isSandbox);
          }
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { isMissingColumnError } = await import("@/lib/merchant.server");
          type BalanceRow = {
            amount_final: number;
            environment?: string | null;
            description: string | null;
            external_id: string | null;
          };
          const fetchPage = async (cols: string, from: number) =>
            (supabaseAdmin.from("invoices") as unknown as {
              select: (c: string) => {
                eq: (col: string, val: string) => {
                  eq: (col: string, val: string) => {
                    order: (col: string) => {
                      range: (a: number, b: number) => PromiseLike<{
                        data: BalanceRow[] | null;
                        error: { code?: string; message: string } | null;
                      }>;
                    };
                  };
                };
              };
            })
              .select(cols)
              .eq("merchant_id", owner.merchantId)
              .eq("status", "PAID")
              .order("created_at")
              .range(from, from + 999);
          let cols = "amount_final, environment, description, external_id";
          let total = 0;
          for (let from = 0; ; from += 1000) {
            let { data, error } = await fetchPage(cols, from);
            if (error && isMissingColumnError(error)) {
              cols = "amount_final, description, external_id";
              ({ data, error } = await fetchPage(cols, from));
            }
            if (error) {
              console.error("[invoices] balance query gagal:", error.message);
              return Response.json(
                { error: "Gagal memuat saldo. Coba lagi sebentar." },
                { status: 500, headers: buildHeaders(rateLimit, owner.isSandbox) },
              );
            }
            const rows = data ?? [];
            for (const row of rows) {
              if (invoiceEnvironment(row) === owner.access.environment) {
                total += row.amount_final || 0;
              }
            }
            if (rows.length < 1000) break;
          }
          return Response.json(
            { balance: total, environment: owner.isSandbox ? "sandbox" : "live" },
            { headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }

        // 2. Reject invoice cancellation via GET
        if (action === "cancel" || action === "batal") {
          return Response.json(
            { error: "Pembatalan invoice via GET tidak diizinkan. Gunakan metode POST." },
            { status: 405, headers: buildHeaders(rateLimit, owner.isSandbox, { Allow: "POST" }) },
          );
        }

        // 3. Reject invoice creation via GET
        if (amountParam !== null) {
          return Response.json(
            { error: "Pembuatan invoice via GET tidak diizinkan. Gunakan metode POST." },
            { status: 405, headers: buildHeaders(rateLimit, owner.isSandbox, { Allow: "POST" }) },
          );
        }

        // 4. Status check via invoice_ref or invoice_id
        if (!ref) {
          return Response.json(
            { error: "Parameter invoice_id atau invoice_ref wajib diisi." },
            { status: 400, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }

        if (!keyHasScope(owner.access, "invoices:read")) {
          return scopeDenied(rateLimit, owner.isSandbox);
        }
        const { getInvoiceByRef, getInvoiceEnvironmentRow } =
          await import("@/lib/invoices.server");
        const refUpper = ref.trim().toUpperCase();
        const envRow = await getInvoiceEnvironmentRow(refUpper, owner.merchantId).catch(
          () => null,
        );
        if (!envRow || !keyCanAccessInvoice(owner.access, envRow)) {
          return Response.json(
            { error: "Invoice tidak ditemukan." },
            { status: 404, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }
        let invoice;
        try {
          invoice = await getInvoiceByRef(refUpper);
        } catch {
          return Response.json(
            { error: "Gagal memuat invoice. Coba lagi sebentar." },
            { status: 500, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
        }

        if (!invoice || invoice.merchant_id !== owner.merchantId) {
          return Response.json(
            { error: "Invoice tidak ditemukan." },
            { status: 404, headers: buildHeaders(rateLimit, owner.isSandbox) },
          );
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
            environment: invoiceEnvironment(envRow),
            qris_image: `${origin}/pay/${invoice.invoice_ref}`,
            pay_url: `${origin}/pay/${invoice.invoice_ref}`,
            expired_at: invoice.expires_at,
            created_at: invoice.created_at,
          },
          {
            headers: buildHeaders(rateLimit, owner.isSandbox, {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
              Pragma: "no-cache",
              Expires: "0",
            }),
          },
        );
      },
    },
  },
});
