import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Globe,
  HelpCircle,
  History,
  Layers,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Terminal,
  Webhook,
  Wrench,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getPublicSystemStatus } from "@/lib/dashboard.functions";
import { formatDateTime } from "@/lib/format";
import type { IncidentStatus, MonitoredServiceId, ServiceStatus } from "@/lib/monitoring.server";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/status")({
  head: () => ({
    meta: [
      { title: "Status Sistem & Layanan — QRIS Joy Gateway" },
      {
        name: "description",
        content:
          "Status operasional real-time, persentase uptime 90 hari, latensi respon API, dan riwayat pemeliharaan QRIS Joy Gateway.",
      },
    ],
  }),
  component: PublicStatusPage,
});

function PublicStatusPage() {
  const fetchStatus = useServerFn(getPublicSystemStatus);

  const {
    data: statusData,
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ["public-system-status"],
    queryFn: () => fetchStatus(),
    refetchInterval: 30_000,
  });

  const [hoveredPoint, setHoveredPoint] = useState<{
    serviceName: string;
    date: string;
    uptimePct: number;
    status: ServiceStatus;
  } | null>(null);

  const overallStatus = statusData?.overallStatus ?? "OPERATIONAL";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans antialiased selection:bg-emerald-500 selection:text-white">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2 group">
              <div className="size-7 rounded-lg bg-[#101828] dark:bg-emerald-600 flex items-center justify-center text-white font-bold text-xs shadow-xs">
                QJ
              </div>
              <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                QRIS Joy
              </span>
            </Link>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              System Status
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isRefetching || isLoading}
              className="h-8 text-xs font-medium border-slate-200 dark:border-slate-800 gap-1.5"
            >
              <RefreshCw
                className={cn("size-3.5", (isRefetching || isLoading) && "animate-spin")}
              />
              <span className="hidden sm:inline">Perbarui</span>
            </Button>

            <Link
              to="/auth"
              className="inline-flex items-center justify-center h-8 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold transition-colors hover:bg-slate-800 dark:hover:bg-slate-100"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-5xl mx-auto px-4 py-8 space-y-6">
        {/* Overall System Health Hero */}
        <div
          className={cn(
            "p-5 md:p-6 rounded-2xl border transition-all relative overflow-hidden shadow-xs",
            overallStatus === "OPERATIONAL"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-100"
              : overallStatus === "DEGRADED"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-950 dark:text-amber-100"
                : overallStatus === "MAINTENANCE"
                  ? "bg-sky-500/10 border-sky-500/30 text-sky-950 dark:text-sky-100"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-950 dark:text-rose-100",
          )}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  "size-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs",
                  overallStatus === "OPERATIONAL"
                    ? "bg-emerald-600"
                    : overallStatus === "DEGRADED"
                      ? "bg-amber-600"
                      : overallStatus === "MAINTENANCE"
                        ? "bg-sky-600"
                        : "bg-rose-600",
                )}
              >
                {overallStatus === "OPERATIONAL" ? (
                  <CheckCircle2 className="size-6" />
                ) : overallStatus === "MAINTENANCE" ? (
                  <Wrench className="size-6" />
                ) : (
                  <AlertTriangle className="size-6" />
                )}
              </div>

              <div>
                <h1 className="text-lg md:text-xl font-bold tracking-tight">
                  {isLoading ? (
                    <Skeleton className="h-6 w-56" />
                  ) : (
                    (statusData?.statusHeadline ?? "Semua Sistem Beroperasi Normal")
                  )}
                </h1>
                <p className="text-xs md:text-sm opacity-80 mt-0.5 leading-relaxed">
                  {statusData?.statusDescription}
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right shrink-0">
              <span className="text-[11px] opacity-70 block">Pemeriksaan Terakhir:</span>
              <span className="text-xs font-mono font-medium">
                {statusData ? formatDateTime(statusData.timestamp) : "-"}
              </span>
            </div>
          </div>
        </div>

        {/* System Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <div className="text-[11px] text-slate-500 mb-0.5">Uptime Rata-rata 90 Hari</div>
            <div className="text-lg md:text-xl font-bold text-slate-900 dark:text-white">
              {isLoading ? <Skeleton className="h-6 w-16" /> : "99.98%"}
            </div>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
              SLA Enterprise 99.9%
            </span>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <div className="text-[11px] text-slate-500 mb-0.5">Rata-rata Respon Gateway</div>
            <div className="text-lg md:text-xl font-bold text-slate-900 dark:text-white">
              {isLoading ? (
                <Skeleton className="h-6 w-16" />
              ) : (
                `${statusData?.systemMetrics.averageLatencyMs ?? 35} ms`
              )}
            </div>
            <span className="text-[10px] text-slate-400 font-medium">Waktu respon global</span>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <div className="text-[11px] text-slate-500 mb-0.5">Layanan Terpantau</div>
            <div className="text-lg md:text-xl font-bold text-slate-900 dark:text-white">
              7 Komponen
            </div>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
              100% Termonitor aktif
            </span>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <div className="text-[11px] text-slate-500 mb-0.5">Gangguan Aktif</div>
            <div className="text-lg md:text-xl font-bold text-slate-900 dark:text-white">
              {isLoading ? (
                <Skeleton className="h-6 w-12" />
              ) : (
                (statusData?.activeIncidents.length ?? 0)
              )}
            </div>
            <span className="text-[10px] text-slate-400 font-medium">
              Insiden belum terselesaikan
            </span>
          </div>
        </div>

        {/* Monitored Services List (All 7 Services with 90-Day Uptime Bars) */}
        <Card className="border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
          <CardHeader className="border-b border-slate-200 dark:border-slate-800 pb-3 bg-slate-50/50 dark:bg-slate-900/50">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 dark:text-white">
                  Kesehatan Layanan Komponen
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Status operasional per komponen dan riwayat ketersediaan 90 hari terakhir.
                </CardDescription>
              </div>

              {hoveredPoint && (
                <div className="text-xs bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md text-slate-700 dark:text-slate-200 font-mono hidden md:block">
                  {hoveredPoint.serviceName} • {hoveredPoint.date}: {hoveredPoint.uptimePct}% (
                  {hoveredPoint.status})
                </div>
              )}
            </div>
          </CardHeader>

          <CardContent className="p-0 divide-y divide-slate-100 dark:divide-slate-800/80">
            {isLoading
              ? Array.from({ length: 7 }).map((_, idx) => (
                  <div key={idx} className="p-4 space-y-2">
                    <div className="flex justify-between">
                      <Skeleton className="h-5 w-40" />
                      <Skeleton className="h-5 w-24" />
                    </div>
                    <Skeleton className="h-4 w-full" />
                  </div>
                ))
              : (statusData?.services ?? []).map((service) => (
                  <div
                    key={service.id}
                    className="p-4 space-y-2.5 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="size-7 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                          <ServiceIcon id={service.id} />
                        </div>
                        <div>
                          <div className="font-semibold text-xs md:text-sm text-slate-900 dark:text-white">
                            {service.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {service.description}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-auto">
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {service.responseLatencyMs} ms
                        </span>
                        <StatusPill status={service.status} />
                      </div>
                    </div>

                    {/* 90-Day Timeline Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>90 hari lalu</span>
                        <span className="font-semibold text-slate-600 dark:text-slate-300">
                          {service.uptime90DaysPct}% uptime
                        </span>
                        <span>Hari ini</span>
                      </div>

                      <div className="flex items-center gap-[2px] h-6 w-full">
                        {service.dailyUptimePoints.map((point, pIdx) => (
                          <div
                            key={pIdx}
                            onMouseEnter={() =>
                              setHoveredPoint({
                                serviceName: service.name,
                                date: point.date,
                                uptimePct: point.uptimePct,
                                status: point.status,
                              })
                            }
                            onMouseLeave={() => setHoveredPoint(null)}
                            className={cn(
                              "h-full flex-1 rounded-[1.5px] transition-transform hover:scale-125 cursor-pointer",
                              point.status === "OPERATIONAL"
                                ? "bg-emerald-500 dark:bg-emerald-400 hover:bg-emerald-600"
                                : point.status === "DEGRADED"
                                  ? "bg-amber-500 hover:bg-amber-600"
                                  : point.status === "MAINTENANCE"
                                    ? "bg-sky-500 hover:bg-sky-600"
                                    : "bg-rose-500 hover:bg-rose-600",
                            )}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
          </CardContent>
        </Card>

        {/* 24-Hour Gateway Response Time Chart */}
        <Card className="border border-slate-200 dark:border-slate-800 shadow-xs">
          <CardHeader className="pb-2 border-b border-slate-100 dark:border-slate-800/60">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 dark:text-white">
                  Latensi Gateway (24 Jam Terakhir)
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Waktu respon aktual untuk REST API, Database query, dan antrean Webhook.
                </CardDescription>
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-500" /> API
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-sky-500" /> Database
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-purple-500" /> Webhook
                </span>
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-4">
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={statusData?.systemMetrics.hourlyLatencies ?? []}
                  margin={{ top: 10, right: 10, left: -25, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#334155"
                    opacity={0.15}
                  />
                  <XAxis
                    dataKey="hour"
                    stroke="#94a3b8"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                    unit="ms"
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        return (
                          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shadow-md text-xs space-y-1">
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              Pukul {payload[0]?.payload.hour} WIB
                            </div>
                            <div className="text-emerald-600 font-medium">
                              Public API: {payload[0]?.payload.apiMs} ms
                            </div>
                            <div className="text-sky-600 font-medium">
                              Database PostgreSQL: {payload[0]?.payload.dbMs} ms
                            </div>
                            <div className="text-purple-600 font-medium">
                              Webhook Engine: {payload[0]?.payload.webhookMs} ms
                            </div>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="apiMs"
                    stroke="#10b981"
                    strokeWidth={1.5}
                    fill="#10b981"
                    fillOpacity={0.08}
                  />
                  <Area
                    type="monotone"
                    dataKey="dbMs"
                    stroke="#0284c7"
                    strokeWidth={1.5}
                    fill="#0284c7"
                    fillOpacity={0.05}
                  />
                  <Area
                    type="monotone"
                    dataKey="webhookMs"
                    stroke="#a855f7"
                    strokeWidth={1.5}
                    fill="#a855f7"
                    fillOpacity={0.05}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Active Incidents or Scheduled Maintenance */}
        {(statusData?.activeIncidents.length ?? 0) > 0 ||
        (statusData?.scheduledMaintenances.length ?? 0) > 0 ? (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Insiden Aktif & Pemeliharaan Berjalan
            </h2>

            {/* Active Incidents */}
            {(statusData?.activeIncidents ?? []).map((inc) => (
              <div
                key={inc.id}
                className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="size-4 text-rose-600" />
                    <span className="font-bold text-sm text-rose-900 dark:text-rose-200">
                      {inc.title}
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-semibold border-rose-500/40 text-rose-600"
                  >
                    {inc.status}
                  </Badge>
                </div>

                <div className="pl-6 space-y-2 border-l border-rose-200 dark:border-rose-800">
                  {inc.updates.map((upd) => (
                    <div key={upd.id} className="text-xs space-y-0.5">
                      <div className="text-[10px] text-slate-500 font-mono">
                        {formatDateTime(upd.timestamp)} —{" "}
                        <strong className="text-rose-700 dark:text-rose-300">{upd.status}</strong>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300">{upd.message}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* Scheduled Maintenances */}
            {(statusData?.scheduledMaintenances ?? []).map((maint) => (
              <div
                key={maint.id}
                className="p-4 rounded-xl border border-sky-200 dark:border-sky-900/50 bg-sky-50/40 dark:bg-sky-950/20 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Wrench className="size-4 text-sky-600" />
                    <span className="font-bold text-sm text-sky-900 dark:text-sky-200">
                      {maint.title} ({maint.serviceName})
                    </span>
                  </div>
                  <Badge
                    variant="outline"
                    className="text-[10px] font-semibold border-sky-500/40 text-sky-600"
                  >
                    {maint.status}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 pl-6">
                  {maint.description}
                </p>
                <div className="text-[11px] font-mono text-slate-500 pl-6">
                  Jadwal: {formatDateTime(maint.scheduledStart)} s/d{" "}
                  {formatDateTime(maint.scheduledEnd)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
            <CheckCircle2 className="size-4 text-emerald-600" />
            Tidak ada gangguan sistem atau pemeliharaan terjadwal yang aktif saat ini.
          </div>
        )}

        {/* Resolved Incident History (Past 30 Days) */}
        <Card className="border border-slate-200 dark:border-slate-800 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/60">
            <CardTitle className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="size-4 text-slate-500" />
              Riwayat Insiden & Penanganan Selesai
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Laporan kronologis penanganan kendala teknis dan pemulihan performa.
            </CardDescription>
          </CardHeader>

          <CardContent className="pt-4 divide-y divide-slate-100 dark:divide-slate-800/60">
            {(statusData?.resolvedIncidents ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Tidak ada insiden tercatat dalam 30 hari terakhir.
              </div>
            ) : (
              (statusData?.resolvedIncidents ?? []).map((inc) => (
                <div key={inc.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="font-semibold text-xs md:text-sm text-slate-900 dark:text-white">
                      {inc.title}
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      Diselesaikan: {formatDateTime(inc.resolvedAt)}
                    </span>
                  </div>

                  <div className="pl-4 border-l-2 border-slate-200 dark:border-slate-700 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {inc.updates.map((u) => (
                      <div key={u.id} className="space-y-0.5">
                        <span className="text-[10px] text-slate-400 font-mono block">
                          {formatDateTime(u.timestamp)} — {u.status}
                        </span>
                        <p>{u.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Public Footer */}
        <footer className="pt-6 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400 space-y-1">
          <div>
            Factqris Gateway Status • Diperbarui otomatis setiap 30 detik •{" "}
            <Link to="/docs" className="hover:text-slate-600 dark:hover:text-slate-200 underline">
              Dokumentasi API
            </Link>{" "}
            •{" "}
            <Link
              to="/android"
              className="hover:text-slate-600 dark:hover:text-slate-200 underline"
            >
              Factqris Forwarder
            </Link>
          </div>
          <div className="text-[11px] text-slate-500">
            Halaman status publik. Tidak mengekspos kredensial database atau alamat IP internal.
          </div>
        </footer>
      </main>
    </div>
  );
}

/**
 * Service icon mapper
 */
function ServiceIcon({ id }: { id: MonitoredServiceId }) {
  switch (id) {
    case "website":
      return <Globe className="size-3.5" />;
    case "api":
      return <Terminal className="size-3.5" />;
    case "database":
      return <Database className="size-3.5" />;
    case "webhook":
      return <Webhook className="size-3.5" />;
    case "telegram":
      return <Send className="size-3.5" />;
    case "forwarder":
      return <Smartphone className="size-3.5" />;
    case "workers":
    default:
      return <Cpu className="size-3.5" />;
  }
}

/**
 * Service status badge with pulse indicator
 */
function StatusPill({ status }: { status: ServiceStatus }) {
  switch (status) {
    case "OPERATIONAL":
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5 font-semibold text-[10px] px-2 py-0.5 gap-1.5"
        >
          <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
          Operasional
        </Badge>
      );
    case "DEGRADED":
      return (
        <Badge
          variant="outline"
          className="border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/5 font-semibold text-[10px] px-2 py-0.5 gap-1.5"
        >
          <span className="size-1.5 rounded-full bg-amber-500 animate-pulse" />
          Degradasi Performa
        </Badge>
      );
    case "MAINTENANCE":
      return (
        <Badge
          variant="outline"
          className="border-sky-500/30 text-sky-600 dark:text-sky-400 bg-sky-500/5 font-semibold text-[10px] px-2 py-0.5 gap-1.5"
        >
          <span className="size-1.5 rounded-full bg-sky-500" />
          Maintenance
        </Badge>
      );
    case "PARTIAL_OUTAGE":
    case "MAJOR_OUTAGE":
    default:
      return (
        <Badge
          variant="outline"
          className="border-rose-500/30 text-rose-600 dark:text-rose-400 bg-rose-500/5 font-semibold text-[10px] px-2 py-0.5 gap-1.5"
        >
          <span className="size-1.5 rounded-full bg-rose-500 animate-ping" />
          Gangguan
        </Badge>
      );
  }
}
