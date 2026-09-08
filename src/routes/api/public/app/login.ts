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
        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "Email dan password wajib diisi." }, { status: 400 });
        }

        const { loginForwarderDevice } = await import("@/lib/appLogin.server");
        const result = await loginForwarderDevice({
          email: parsed.email.trim().toLowerCase(),
          password: parsed.password,
          device: (parsed.device ?? "HP").trim(),
        });

        if (!result.ok) {
          return Response.json({ error: result.error }, { status: result.status });
        }

        return Response.json({
          license_key: result.licenseKey,
          store_name: result.storeName,
          email: result.email,
          server_version: APP_VERSION,
          min_supported_version: MIN_SUPPORTED_APK_VERSION,
        });
      },
    },
  },
});
