import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { APP_VERSION, MIN_SUPPORTED_APK_VERSION } from "@/lib/appVersion";

const bodySchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(6).max(200),
  device: z.string().max(60).optional().nullable(),
  version: z.string().max(20).optional().nullable(),
});

/**
 * Login aplikasi Android memakai akun website yang sama.
 * Mengembalikan license key device (bukan data pribadi lain).
 */
export const Route = createFileRoute("/api/public/app/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { checkRateLimitPersistent } = await import("@/lib/ratelimit.server");
        const { extractClientIp } = await import("@/lib/security-helpers.server");
        const limit = await checkRateLimitPersistent(
          `login_ip:${extractClientIp(request)}`,
          10,
          60,
        );

        const secHeaders = {
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "X-RateLimit-Limit": "10",
          "X-RateLimit-Remaining": String(limit.remaining),
        };

        if (!limit.allowed) {
          return Response.json(
            { error: "Terlalu banyak percobaan login. Silakan tunggu 1 menit." },
            { status: 429, headers: secHeaders },
          );
        }

        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Email dan password wajib diisi." }, { status: 400, headers: secHeaders });
        }

        // Batas per-email (persisten) menahan credential stuffing
        // walau IP berganti-ganti.
        const emailLimit = await checkRateLimitPersistent(
          `login_email:${parsed.email.trim().toLowerCase()}`,
          5,
          300,
        );
        if (!emailLimit.allowed) {
          return Response.json(
            { error: "Terlalu banyak percobaan login untuk email ini. Silakan tunggu beberapa menit." },
            { status: 429, headers: { ...secHeaders, "Retry-After": String(emailLimit.resetSeconds) } },
          );
        }

        try {
          const { loginForwarderDevice } = await import("@/lib/appLogin.server");
          const result = await loginForwarderDevice({
            email: parsed.email.trim().toLowerCase(),
            password: parsed.password,
            device: (parsed.device ?? "HP").trim(),
          });

          if (!result.ok) {
            return Response.json({ error: result.error }, { status: result.status, headers: secHeaders });
          }

          return Response.json(
            {
              license_key: result.licenseKey,
              store_name: result.storeName,
              email: result.email,
              server_version: APP_VERSION,
              min_supported_version: MIN_SUPPORTED_APK_VERSION,
            },
            { headers: secHeaders },
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat memproses login.";
          console.error("[app/login] unhandled error:", msg);
          return Response.json(
            { error: "Terjadi kesalahan internal server saat login." },
            { status: 500, headers: secHeaders },
          );
        }
      },
    },
  },
});
