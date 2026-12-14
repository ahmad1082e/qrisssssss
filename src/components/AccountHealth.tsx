import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { listDevices } from "@/lib/devices.functions";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
 * Ringkasan kesehatan akun dari pemeriksaan nyata yang sudah ada:
 * heartbeat perangkat Android, status sistem publik, QRIS tersimpan,
 * webhook terkonfigurasi, dan pemakaian API key terakhir. Yang tidak
 * bisa dicek ditampilkan apa adanya, tidak dianggap sehat.
 */

type HealthState = "ok" | "warn" | "bad" | "unknown";

const DOT: Record<HealthState, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive",
  unknown: "bg-muted-foreground",
};

export function AccountHealth({
  hasQris,
  webhookConfigured,
  apiKeyLastUsedAt,
  systemStatus,
  systemStatusError,
}: {
  hasQris: boolean;
  webhookConfigured: boolean;
  apiKeyLastUsedAt: string | null;
  systemStatus: string | null;
  systemStatusError: boolean;
}) {
  const fetchDevices = useServerFn(listDevices);
  const devicesQuery = useQuery({
    queryKey: ["devices"],
    queryFn: () => fetchDevices(),
    retry: false,
    staleTime: 30_000,
  });

  const activeDevices = (devicesQuery.data?.devices ?? []).filter((d) => !d.revokedAt);
  const lastSeen = activeDevices
    .map((d) => d.lastSeenAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const lastSeenMinutes = lastSeen
    ? Math.round((Date.now() - new Date(lastSeen).getTime()) / 60_000)
    : null;

  const deviceRow: { label: string; state: HealthState; detail: string; to: string } =
    devicesQuery.isError || devicesQuery.data?.available === false
      ? {
          label: "Perangkat Android",
          state: "unknown",
          detail: "Pemeriksaan perangkat gagal. Buka halaman perangkat untuk mencoba lagi.",
          to: "/dashboard/devices",
        }
      : activeDevices.length === 0
        ? {
            label: "Perangkat Android",
            state: "warn",
            detail: "Belum ada HP forwarder terhubung.",
            to: "/dashboard/devices",
          }
        : lastSeenMinutes !== null && lastSeenMinutes <= 20
          ? {
              label: "Perangkat Android",
              state: "ok",
              detail: `Terhubung, terakhir aktif ${formatDateTime(lastSeen)}.`,
              to: "/dashboard/devices",
            }
          : {
              label: "Perangkat Android",
              state: "warn",
              detail: lastSeen
                ? `Terakhir aktif ${formatDateTime(lastSeen)}. Periksa HP dan koneksinya.`
                : "Terdaftar, tapi belum pernah mengirim aktivitas.",
              to: "/dashboard/devices",
            };

  const rows: { label: string; state: HealthState; detail: string; to: string }[] = [
    deviceRow,
    {
      label: "QRIS toko",
      state: hasQris ? "ok" : "warn",
      detail: hasQris
        ? "QRIS statis sudah tersimpan."
        : "QRIS belum disimpan, tagihan belum bisa dibuat.",
      to: "/dashboard/qris",
    },
    {
      label: "Webhook",
      state: webhookConfigured ? "ok" : "unknown",
      detail: webhookConfigured
        ? "URL webhook sudah terkonfigurasi."
        : "Belum terkonfigurasi. Perlu hanya bila kamu memakai integrasi API.",
      to: "/dashboard/integrations",
    },
    {
      label: "API",
      state: apiKeyLastUsedAt ? "ok" : "unknown",
      detail: apiKeyLastUsedAt
        ? `API key terakhir dipakai ${formatDateTime(apiKeyLastUsedAt)}.`
        : "Belum ada pemakaian API key tercatat.",
      to: "/dashboard/integrations",
    },
    {
      label: "Layanan Falyzx",
      state: systemStatusError
        ? "unknown"
        : systemStatus === "OPERATIONAL"
          ? "ok"
          : systemStatus === "MAINTENANCE" || systemStatus === "DEGRADED"
            ? "warn"
            : systemStatus
              ? "bad"
              : "unknown",
      detail: systemStatusError
        ? "Pemeriksaan status layanan gagal."
        : systemStatus === "OPERATIONAL"
          ? "Layanan berjalan menurut pemeriksaan terakhir."
          : systemStatus
            ? "Ada catatan pada status layanan. Lihat halaman status."
            : "Status layanan belum dicek.",
      to: "/status",
    },
  ];

  return (
    <section
      aria-label="Kesehatan akun"
      className="rounded-lg border border-border bg-card print:hidden"
    >
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Kesehatan akun</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Hasil pemeriksaan nyata terakhir. Yang belum bisa dicek ditandai apa adanya.
        </p>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.label}>
            <Link to={row.to} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/60">
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", DOT[row.state])}
              />
              <span className="w-36 shrink-0 text-xs font-semibold">{row.label}</span>
              <span className="min-w-0 text-xs text-muted-foreground">{row.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
