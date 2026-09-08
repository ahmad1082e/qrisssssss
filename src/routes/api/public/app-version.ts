import { createFileRoute } from "@tanstack/react-router";
import { APP_VERSION, APP_VERSION_CODE, MIN_SUPPORTED_APK_VERSION } from "@/lib/appVersion";

/**
 * Dipakai app Android untuk memastikan versinya sama dengan versi server/website.
 * Publik & read-only: tidak mengembalikan data merchant apa pun.
 */
export const Route = createFileRoute("/api/public/app-version")({
  server: {
    handlers: {
      GET: async () =>
        Response.json(
          {
            version: APP_VERSION,
            version_code: APP_VERSION_CODE,
            min_supported_version: MIN_SUPPORTED_APK_VERSION,
          },
          { headers: { "cache-control": "public, max-age=60" } },
        ),
    },
  },
});
