import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FalyzxBrand } from "@/components/FalyzxLogo";
import { getPublicSystemStatus } from "@/lib/dashboard.functions";
import { formatDateTime } from "@/lib/format";
import type { ServiceStatus } from "@/lib/monitoring.server";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/status")({
  head: () => ({
    meta: [
      { title: "Status layanan — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Hasil pengecekan komponen FALYZX GATEWAY saat halaman dibuka, plus riwayat pengecekan berkala yang tercatat di server.",
      },
    ],
  }),
  component: PublicStatusPage,
});

const STATUS_LABEL: Record<ServiceStatus, string> = {
  OPERATIONAL: "Merespons",
  DEGRADED: "Lambat / sebagian bermasalah",
  PARTIAL_OUTAGE: "Sebagian tidak merespons",
  MAJOR_OUTAGE: "Tidak merespons",
  MAINTENANCE: "Sedang diperbaiki",
  UNKNOWN: "Belum dicek",
  ERROR: "Pengecekan gagal",
};

function PublicStatusPage() {
  const fetchStatus = useServerFn(getPublicSystemStatus);

  const {
    data: statusData,
    isLoading,
    isError,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["public-system-status"],
    queryFn: () => fetchStatus(),
    refetchInterval: 30_000,
  });

  const averageLatencyMs = statusData?.systemMetrics.averageLatencyMs ?? null;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2">
              <FalyzxBrand iconSize={28} showBadge={false} />
            </Link>
            <span className="hidden text-border sm:inline">/</span>
            <span className="hidden whitespace-nowrap text-sm text-muted-foreground sm:inline">
              Status layanan
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isRefetching || isLoading}
              className="h-9 rounded-md text-sm"
            >
              <RefreshCw
                className={cn("size-3.5", (isRefetching || isLoading) && "animate-spin")}
              />
              <span className="hidden sm:inline">Perbarui</span>
            </Button>
            <Button
              asChild
              size="sm"
              className="h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary/90"
            >
              <Link to="/auth">Dashboard</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Status layanan</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Halaman ini menampilkan hasil pengecekan saat kamu membukanya, lalu diperbarui tiap 30
          detik.{" "}
          {statusData?.history
            ? "Bagian Riwayat di bawah dihitung dari pengecekan berkala yang tercatat di server."
            : "Belum ada data riwayat, jadi tidak ada angka uptime atau grafik masa lalu di sini."}
        </p>

        {isError && !statusData ? (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
          >
            <p className="text-sm font-semibold text-destructive">Hasil pengecekan gagal dimuat.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Periksa koneksi kamu, lalu coba lagi. Halaman ini juga mencoba lagi tiap 30 detik.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              className="mt-3 h-9 rounded-md text-sm"
            >
              Coba lagi
            </Button>
          </div>
        ) : null}

        <div className="mt-6 border-y border-border py-5" aria-busy={isLoading}>
          {isLoading ? (
            <>
              <span className="sr-only">Memuat status layanan…</span>
              <Skeleton className="h-6 w-64" />
            </>
          ) : (
            <p className="text-lg font-semibold">
              {statusData?.statusHeadline ?? "Hasil pengecekan belum tersedia"}
            </p>
          )}
          {statusData?.statusDescription ? (
            <p className="mt-1 text-sm text-muted-foreground">{statusData.statusDescription}</p>
          ) : null}
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Pengecekan terakhir</dt>
              <dd className="nums mt-1 font-medium">
                {statusData ? formatDateTime(statusData.timestamp) : "-"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Rata-rata waktu respon yang diukur</dt>
              <dd className="nums mt-1 font-medium">
                {isLoading
                  ? "-"
                  : averageLatencyMs === null
                    ? "Tidak diukur"
                    : `${averageLatencyMs} ms`}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Gangguan yang tercatat</dt>
              <dd className="nums mt-1 font-medium">
                {isLoading ? "-" : (statusData?.activeIncidents.length ?? 0)}
              </dd>
            </div>
          </dl>
        </div>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Komponen</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Waktu respon hanya ditampilkan untuk komponen yang benar-benar diukur saat pengecekan.
          </p>

          <ul className="mt-4 divide-y divide-border border-y border-border">
            {isLoading ? (
              Array.from({ length: 7 }).map((_, idx) => (
                <li key={idx} className="py-4">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="mt-2 h-4 w-72" />
                </li>
              ))
            ) : (statusData?.services.length ?? 0) === 0 ? (
              <li className="py-4 text-sm text-muted-foreground">
                {isError ? "Daftar komponen belum bisa dimuat." : "Belum ada komponen yang dicek."}
              </li>
            ) : (
              (statusData?.services ?? []).map((service) => (
                <li
                  key={service.id}
                  className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold">{service.name}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{service.description}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{service.checkNote}</p>
                  </div>
                  <div className="shrink-0 text-sm sm:text-right">
                    <p
                      className={cn(
                        "font-medium",
                        service.status === "OPERATIONAL"
                          ? "text-success"
                          : service.status === "MAINTENANCE"
                            ? "text-primary-strong"
                            : service.status === "MAJOR_OUTAGE" || service.status === "ERROR"
                              ? "text-destructive"
                              : service.status === "UNKNOWN"
                                ? "text-muted-foreground"
                                : "text-warning",
                      )}
                    >
                      {STATUS_LABEL[service.status]}
                    </p>
                    <p className="nums mt-1 text-muted-foreground">
                      {service.responseLatencyMs === null
                        ? "Waktu respon tidak diukur"
                        : `${service.responseLatencyMs} ms`}
                    </p>
                  </div>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Antrean webhook</h2>
          {statusData?.outbox.available ? (
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-muted-foreground">Menunggu kirim ulang</dt>
                <dd className="nums mt-1 font-medium">{statusData.outbox.pending}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Sedang diproses</dt>
                <dd className="nums mt-1 font-medium">{statusData.outbox.processing}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Gagal, akan dicoba lagi</dt>
                <dd className="nums mt-1 font-medium">{statusData.outbox.failed}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Berhenti setelah percobaan habis</dt>
                <dd className="nums mt-1 font-medium">{statusData.outbox.dead}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {statusData && !statusData.outbox.available
                ? statusData.outbox.note
                : "Kesehatan antrean webhook belum diukur."}
            </p>
          )}
          {statusData?.outbox.available && statusData.outbox.oldestPendingAt && (
            <p className="nums mt-3 text-sm text-muted-foreground">
              Antrean tertua menunggu sejak {formatDateTime(statusData.outbox.oldestPendingAt)}.
            </p>
          )}
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Riwayat</h2>
          {statusData?.history ? (
            <div className="mt-2">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Dihitung dari{" "}
                <span className="nums font-medium text-foreground">
                  {statusData.history.checks.toLocaleString("id-ID")} pengecekan
                </span>{" "}
                yang tercatat di server sejak {formatDateTime(statusData.history.since)} (pengecekan
                berkala tiap 5 menit, terakhir {formatDateTime(statusData.history.until)}). Pada{" "}
                <span className="nums font-medium text-foreground">
                  {statusData.history.respondingPercent.toLocaleString("id-ID")}%
                </span>{" "}
                pengecekan, semua komponen yang diukur merespons.
              </p>
              <ul className="mt-4 divide-y divide-border border-y border-border">
                {statusData.history.perService.map((svc) => (
                  <li key={svc.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                    <span className="font-medium">
                      {statusData.services.find((s) => s.id === svc.id)?.name ?? svc.id}
                    </span>
                    <span className="nums text-muted-foreground">
                      {svc.respondingPercent.toLocaleString("id-ID")}% merespons dari{" "}
                      {svc.checks.toLocaleString("id-ID")} pengecekan
                    </span>
                  </li>
                ))}
              </ul>
              {statusData.history.recentProblems.length > 0 && (
                <>
                  <p className="mt-4 text-sm font-semibold">Pengecekan bermasalah terakhir</p>
                  <ul className="mt-2 divide-y divide-border border-y border-border">
                    {statusData.history.recentProblems.map((problem) => (
                      <li
                        key={problem.ts}
                        className="flex items-center justify-between gap-4 py-3 text-sm"
                      >
                        <span className="nums text-muted-foreground">
                          {formatDateTime(problem.ts)}
                        </span>
                        <span className="font-medium text-warning">
                          {STATUS_LABEL[problem.overall]}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : (
            statusData &&
            statusData.activeIncidents.length === 0 &&
            statusData.scheduledMaintenances.length === 0 &&
            statusData.resolvedIncidents.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">Belum ada data riwayat.</p>
            )
          )}

          {(statusData?.activeIncidents.length ?? 0) > 0 && (
            <ul className="mt-4 divide-y divide-border border-y border-border">
              {(statusData?.activeIncidents ?? []).map((inc) => (
                <li key={inc.id} className="py-4">
                  <p className="text-sm font-semibold">{inc.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {inc.serviceName} — sejak {formatDateTime(inc.createdAt)}
                  </p>
                  {inc.updates.map((upd) => (
                    <p key={upd.id} className="mt-2 text-sm text-muted-foreground">
                      {formatDateTime(upd.timestamp)} — {upd.message}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}

          {(statusData?.scheduledMaintenances.length ?? 0) > 0 && (
            <ul className="mt-4 divide-y divide-border border-y border-border">
              {(statusData?.scheduledMaintenances ?? []).map((maint) => (
                <li key={maint.id} className="py-4">
                  <p className="text-sm font-semibold">
                    {maint.title} ({maint.serviceName})
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">{maint.description}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Jadwal: {formatDateTime(maint.scheduledStart)} sampai{" "}
                    {formatDateTime(maint.scheduledEnd)}
                  </p>
                </li>
              ))}
            </ul>
          )}

          {(statusData?.resolvedIncidents.length ?? 0) > 0 && (
            <ul className="mt-4 divide-y divide-border border-y border-border">
              {(statusData?.resolvedIncidents ?? []).map((inc) => (
                <li key={inc.id} className="py-4">
                  <p className="text-sm font-semibold">{inc.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Selesai: {formatDateTime(inc.resolvedAt)}
                  </p>
                  {inc.updates.map((upd) => (
                    <p key={upd.id} className="mt-2 text-sm text-muted-foreground">
                      {formatDateTime(upd.timestamp)} — {upd.message}
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="mt-12 border-t border-border pt-5 text-sm text-muted-foreground">
          FALYZX GATEWAY ·{" "}
          <Link to="/docs" className="text-primary-strong underline underline-offset-4">
            Dokumentasi API
          </Link>{" "}
          ·{" "}
          <Link to="/android" className="text-primary-strong underline underline-offset-4">
            Aplikasi Android
          </Link>
        </footer>
      </main>
    </div>
  );
}
