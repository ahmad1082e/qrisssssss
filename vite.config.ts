import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, loadEnv } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

// Konfigurasi Vite biasa untuk TanStack Start.
// Nitro hanya dipasang saat build: preset bawaan node-server untuk
// VPS/PM2, bisa diganti lewat NITRO_PRESET (mis. vercel di vercel.json).
export default defineConfig(({ command, mode }) => {
  // Sematkan variabel VITE_* dari lingkungan build ke import.meta.env,
  // sama seperti perilaku konfigurasi sebelumnya.
  const loadedEnv = loadEnv(mode, process.cwd(), "VITE_");
  const envDefine: Record<string, string> = {};
  for (const [key, value] of Object.entries(loadedEnv)) {
    envDefine[`import.meta.env.${key}`] = JSON.stringify(value);
  }

  return {
    define: envDefine,
    css: { transformer: "lightningcss" },
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
      dedupe: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@tanstack/query-core",
      ],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
      ignoreOutdatedRequests: true,
    },
    server: {
      host: "::",
      port: 8080,
      allowedHosts: true,
    },
    plugins: [
      tailwindcss(),
      tsConfigPaths({ projects: ["./tsconfig.json"] }),
      tanstackStart({
        importProtection: {
          behavior: "error",
          client: {
            files: ["**/server/**"],
            specifiers: ["server-only"],
          },
        },
        // Entry server diarahkan ke src/server.ts (pembungkus error SSR kita).
        server: { entry: "server" },
      }),
      ...(command === "build"
        ? [nitro({ preset: process.env["NITRO_PRESET"] || "node-server" })]
        : []),
      viteReact(),
    ],
  };
});
