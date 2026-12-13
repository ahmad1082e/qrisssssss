import { createFileRoute } from "@tanstack/react-router";
import { APP_VERSION, APP_VERSION_CODE, MIN_SUPPORTED_APK_VERSION } from "@/lib/appVersion";
import { RELEASE_NOTES } from "@/lib/ops-shared";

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
            // Catatan rilis terbaru (publik, tanpa data merchant) supaya
            // APK/web bisa memberi tahu apa yang berubah.
            latest_release: RELEASE_NOTES[0]
              ? {
                  version: RELEASE_NOTES[0].version,
                  date: RELEASE_NOTES[0].date,
                  notes: RELEASE_NOTES[0].notes,
                }
              : null,
          },
          { headers: { "cache-control": "public, max-age=60" } },
        ),
    },
  },
});
