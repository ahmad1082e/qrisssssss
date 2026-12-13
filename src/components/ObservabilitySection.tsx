import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { getObservabilityAction } from "@/lib/ops.functions";

/**
 * Diagnostik toko kamu dari data asli: latensi/error API sandbox
 * tercatat, pengiriman webhook, antrean keluar, konektivitas
 * perangkat, dan kesegaran sinkronisasi. Yang belum terukur tampil
 * persis "Belum diukur".
 */
function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-bold tabular-nums">{value}</dd>
      {note && <p className="mt-0.5 text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}

export function ObservabilitySection() {
  const fetchObservability = useServerFn(getObservabilityAction);
  const query = useQuery({
    queryKey: ["observability"],
    queryFn: () => fetchObservability({}),
    refetchInterval: 30_000,
  });

  return (
    <Card className="border-border bg-card shadow-xs">
      <CardHeader className="border-b border-border p-4 sm:p-5">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Activity className="size-4 text-primary-strong" />
          Diagnostik toko kamu
        </CardTitle>
        <CardDescription className="text-xs">
          Angka 7 hari terakhir dari catatan asli toko kamu. Bagian yang belum ada catatannya
          ditandai Belum diukur.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 sm:p-5">
        {query.isPending ? (
          <div className="space-y-2" role="status" aria-label="Memuat diagnostik">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : query.isError ? (
          <div className="text-sm text-muted-foreground" role="alert">
            Diagnostik gagal dimuat.{" "}
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            <section aria-label="API">
              <h3 className="mb-2 text-sm font-semibold">API (playground sandbox tercatat)</h3>
              {!query.data.api.available ? (
                <p className="text-xs text-muted-foreground">
                  Belum diukur — riwayat request persisten belum aktif (migration Batch C belum
                  dijalankan), jadi latensi dan error rate API belum punya catatan.
                </p>
              ) : (
                <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <Metric
                    label="Request tercatat"
                    value={query.data.api.summary.samples.toLocaleString("id-ID")}
                  />
                  <Metric
                    label="Latensi rata-rata"
                    value={
                      query.data.api.summary.averageMs === null
                        ? "Belum diukur"
                        : `${query.data.api.summary.averageMs} ms`
                    }
                  />
                  <Metric
                    label="Latensi p95"
                    value={
                      query.data.api.summary.p95Ms === null
                        ? "Belum diukur"
                        : `${query.data.api.summary.p95Ms} ms`
                    }
                  />
                  <Metric
                    label="Error rate (status 4xx/5xx)"
                    value={
                      query.data.api.summary.errorRatePercent === null
                        ? "Belum diukur"
                        : `${query.data.api.summary.errorRatePercent}%`
                    }
                  />
                </dl>
              )}
              <p className="mt-2 text-[11px] text-muted-foreground">
                Latensi probe layanan global yang terukur saat ini:{" "}
                {query.data.probe.averageLatencyMs === null
                  ? "Belum diukur"
                  : `${query.data.probe.averageLatencyMs} ms`}
                {query.data.probe.historyChecks !== null &&
                  ` · Riwayat probe berkala: ${query.data.probe.historyChecks.toLocaleString("id-ID")} pengecekan, ${query.data.probe.historyRespondingPercent}% merespons`}
                .
              </p>
            </section>

            <section aria-label="Webhook dan antrean">
              <h3 className="mb-2 text-sm font-semibold">Webhook dan antrean keluar</h3>
              <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Metric
                  label="Pengiriman tercatat"
                  value={query.data.webhook.deliveries.toLocaleString("id-ID")}
                  note={
                    query.data.webhook.lastDeliveryAt
                      ? `Terakhir ${formatDateTime(query.data.webhook.lastDeliveryAt)}`
                      : "Belum ada pengiriman tercatat."
                  }
                />
                <Metric
                  label="Berhasil"
                  value={
                    query.data.webhook.successRatePercent === null
                      ? "Belum diukur"
                      : `${query.data.webhook.successRatePercent}%`
                  }
                  note={`${query.data.webhook.succeeded} berhasil, ${query.data.webhook.failed} gagal`}
                />
                <Metric
                  label="Antrean menunggu"
                  value={
                    query.data.queue.available
                      ? String(query.data.queue.pending + query.data.queue.failed)
                      : "Belum diukur"
                  }
                  note={
                    query.data.queue.available
                      ? query.data.queue.oldestPendingAt
                        ? `Tertua sejak ${formatDateTime(query.data.queue.oldestPendingAt)}`
                        : "Tidak ada yang menunggu."
                      : query.data.queue.note
                  }
                />
                <Metric
                  label="Antrean berhenti (dead)"
                  value={
                    query.data.queue.available ? String(query.data.queue.dead) : "Belum diukur"
                  }
                />
              </dl>
            </section>

            <section aria-label="Perangkat dan sinkronisasi">
              <h3 className="mb-2 text-sm font-semibold">Perangkat dan sinkronisasi</h3>
              {!query.data.devices.available ? (
                <p className="text-xs text-muted-foreground">
                  Belum diukur — data perangkat belum aktif (migration perangkat belum dijalankan).
                </p>
              ) : (
                <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <Metric
                    label="Perangkat tersambung"
                    value={`${query.data.devices.online} dari ${query.data.devices.total}`}
                    note="Heartbeat dalam 15 menit terakhir."
                  />
                  <Metric
                    label="Tidak tersambung / diputuskan"
                    value={`${query.data.devices.offline} / ${query.data.devices.revoked}`}
                  />
                  <Metric
                    label="Antrean di HP menunggu kirim"
                    value={
                      query.data.devices.pendingQueueTotal === null
                        ? "Belum diukur"
                        : String(query.data.devices.pendingQueueTotal)
                    }
                  />
                  <Metric
                    label="APK perlu diperbarui"
                    value={String(query.data.devices.outdatedCount)}
                    note="Lihat halaman Pembaruan untuk rinciannya."
                  />
                </dl>
              )}
              <p className="mt-2 text-[11px] text-muted-foreground tabular-nums">
                Notifikasi terakhir masuk:{" "}
                {query.data.sync.lastNotificationAt
                  ? formatDateTime(query.data.sync.lastNotificationAt)
                  : "belum ada catatan"}
                {" · "}Heartbeat perangkat terakhir:{" "}
                {query.data.sync.lastDeviceSeenAt
                  ? formatDateTime(query.data.sync.lastDeviceSeenAt)
                  : "belum ada catatan"}
                . Sepi notifikasi bisa berarti memang belum ada pembayaran.
              </p>
            </section>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
