import { useId, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import {
  exportReport,
  getReport,
  listReportDownloads,
  type ReportQueryInput,
} from "@/lib/reports.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/reports")({
  head: () => ({
    meta: [
      { title: "Pusat Laporan — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Laporan harian, mingguan, dan bulanan toko kamu dengan unduhan CSV, PDF, dan Excel.",
      },
    ],
  }),
  component: ReportsPage,
});

type PeriodKind = ReportQueryInput["kind"];
const PERIODS: Array<{ kind: PeriodKind; label: string }> = [
  { kind: "DAILY", label: "Harian" },
  { kind: "WEEKLY", label: "Mingguan" },
  { kind: "MONTHLY", label: "Bulanan" },
  { kind: "CUSTOM", label: "Rentang" },
];

function todayWib(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`;
  return String(n);
}

function ReportsPage() {
  const queryClient = useQueryClient();
  const sourceId = useId();
  const startId = useId();
  const endId = useId();
  const [kind, setKind] = useState<PeriodKind>("WEEKLY");
  const [customStart, setCustomStart] = useState(todayWib());
  const [customEnd, setCustomEnd] = useState(todayWib());
  const [source, setSource] = useState("");

  const input: ReportQueryInput = {
    kind,
    customStart: kind === "CUSTOM" ? customStart : undefined,
    customEnd: kind === "CUSTOM" ? customEnd : undefined,
    source: source || undefined,
  };
  const customReady = kind !== "CUSTOM" || (Boolean(customStart) && Boolean(customEnd));

  const fetchReport = useServerFn(getReport);
  const report = useQuery({
    queryKey: ["report", input],
    queryFn: () => fetchReport({ data: input }),
    enabled: customReady,
  });

  const fetchDownloads = useServerFn(listReportDownloads);
  const downloads = useQuery({
    queryKey: ["report-downloads"],
    queryFn: () => fetchDownloads(),
  });

  const runExport = useServerFn(exportReport);
  const exportMutation = useMutation({
    mutationFn: (format: "CSV" | "PDF" | "XLS") => runExport({ data: { ...input, format } }),
    onSuccess: (res) => {
      const blob =
        res.encoding === "base64"
          ? new Blob([Uint8Array.from(atob(res.content), (c) => c.charCodeAt(0))], {
              type: res.contentType,
            })
          : new Blob([res.content], { type: res.contentType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`${res.filename} terunduh (${res.rowCount.toLocaleString("id-ID")} baris).`);
      if (!res.recorded) {
        toast.message(
          "Unduhan jalan, riwayat belum tercatat karena migration report_downloads belum dijalankan di Supabase.",
        );
      }
      void queryClient.invalidateQueries({ queryKey: ["report-downloads"] });
    },
    onError: (err: Error) => toast.error(err.message || "Unduhan gagal. Coba lagi."),
  });

  const summary = report.data?.summary;
  const cards = summary
    ? [
        { label: "Pendapatan lunas", value: formatIDR(summary.paidRevenue) },
        { label: "Transaksi lunas", value: summary.paidCount.toLocaleString("id-ID") },
        { label: "Total tagihan", value: summary.total.toLocaleString("id-ID") },
        {
          label: "Menunggu pembayaran",
          value: `${summary.pendingCount.toLocaleString("id-ID")} · ${formatIDR(summary.pendingAmount)}`,
        },
        { label: "Kedaluwarsa", value: summary.expiredCount.toLocaleString("id-ID") },
        { label: "Dibatalkan", value: summary.cancelledCount.toLocaleString("id-ID") },
        { label: "Rasio keberhasilan", value: `${summary.successRate}%` },
        { label: "Rata-rata nilai lunas", value: formatIDR(summary.averageOrderValue) },
      ]
    : [];

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight md:text-2xl">Pusat Laporan</h1>
          <p className="mt-1 text-xs text-muted-foreground md:text-sm">
            Ringkasan tagihan toko kamu per periode, dengan unduhan CSV, PDF, dan Excel.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => {
            void report.refetch();
            void downloads.refetch();
          }}
          disabled={report.isRefetching}
        >
          <RefreshCw className={cn("size-3.5", report.isRefetching && "animate-spin")} />
          Perbarui
        </Button>
      </div>

      <Card className="border-border shadow-xs">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-4">
            <div
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted p-1"
              role="group"
              aria-label="Periode laporan"
            >
              {PERIODS.map((p) => (
                <button
                  key={p.kind}
                  type="button"
                  onClick={() => setKind(p.kind)}
                  aria-pressed={kind === p.kind}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-xs font-medium",
                    kind === p.kind
                      ? "bg-card font-semibold text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {kind === "CUSTOM" && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label htmlFor={startId} className="text-muted-foreground">
                  Mulai
                </label>
                <input
                  id={startId}
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="nums h-8 rounded-md border border-input bg-background px-2 text-xs"
                />
                <label htmlFor={endId} className="text-muted-foreground">
                  Selesai
                </label>
                <input
                  id={endId}
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="nums h-8 rounded-md border border-input bg-background px-2 text-xs"
                />
              </div>
            )}

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor={sourceId} className="text-muted-foreground">
                Sumber aplikasi
              </label>
              <select
                id={sourceId}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="h-8 max-w-48 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="">Semua sumber</option>
                {(report.data?.sources ?? []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Transaksi sandbox tidak diikutkan. Filter sumber aplikasi memakai notifikasi yang
            cocok ke tagihan, jadi tagihan tanpa notifikasi cocok tidak masuk saat filter aktif.
          </p>
          {report.data && (
            <p className="text-xs font-medium">
              Periode: {report.data.range.label}
              {source ? ` · Sumber: ${source}` : ""}
            </p>
          )}
        </CardContent>
      </Card>

      {report.isError && !summary && (
        <div
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center"
          role="alert"
        >
          <p className="text-sm font-semibold">Laporan gagal dimuat</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {report.error instanceof Error ? report.error.message : "Coba lagi sebentar lagi."}
          </p>
          <Button
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => void report.refetch()}
          >
            Coba lagi
          </Button>
        </div>
      )}

      {report.isLoading && !summary && (
        <div className="space-y-6" aria-label="Memuat laporan">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      )}

      {summary && (
        <>
          {report.data?.truncated && (
            <p
              role="note"
              className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs leading-relaxed"
            >
              Data periode ini {report.data.total.toLocaleString("id-ID")} tagihan, yang terambil{" "}
              {summary.total.toLocaleString("id-ID")}. Ringkasan dan unduhan dihitung dari yang
              terambil. Persempit rentang untuk hasil yang utuh.
            </p>
          )}
          {summary.total === 0 && (
            <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
              Belum ada tagihan pada periode ini.
            </p>
          )}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {cards.map((c) => (
              <div key={c.label} className="rounded-lg border border-border bg-card p-4">
                <p className="text-[11px] font-medium text-muted-foreground">{c.label}</p>
                <p className="nums mt-1 truncate text-base font-bold tracking-tight md:text-lg">
                  {c.value}
                </p>
              </div>
            ))}
          </div>

          <Card className="border-border shadow-xs">
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="text-base font-semibold">
                Pendapatan lunas per {kind === "DAILY" ? "jam" : "hari"}
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Dari tagihan lunas yang dibuat pada periode ini (WIB).
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={summary.buckets}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="var(--muted-foreground)"
                      opacity={0.15}
                    />
                    <XAxis
                      dataKey="label"
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={compact}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const b = payload[0]!.payload as (typeof summary.buckets)[number];
                        return (
                          <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-xs shadow-md">
                            <p className="font-semibold">{label}</p>
                            <p className="nums font-medium text-primary-strong">
                              Pendapatan lunas: {formatIDR(b.paidRevenue)}
                            </p>
                            <p className="nums">Lunas: {b.paidCount} tagihan</p>
                            <p className="nums text-muted-foreground">
                              Tagihan dibuat: {b.created}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="paidRevenue" fill="#007BFF" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card className="border-border shadow-xs">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="text-base font-semibold">Per sumber aplikasi</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Berdasarkan aplikasi asal notifikasi yang cocok ke tagihan.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 text-xs">
                {summary.bySource.length === 0 ? (
                  <p className="text-muted-foreground">Belum ada tagihan pada periode ini.</p>
                ) : (
                  <ul className="space-y-2">
                    {summary.bySource.map((s) => (
                      <li key={s.source} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {s.source}{" "}
                          <span className="nums text-muted-foreground">
                            · {s.count.toLocaleString("id-ID")} tagihan
                          </span>
                        </span>
                        <span className="nums shrink-0 font-semibold">
                          {formatIDR(s.paidRevenue)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card className="border-border shadow-xs">
              <CardHeader className="border-b border-border pb-3">
                <CardTitle className="text-base font-semibold">Per status</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Jumlah dan nominal tagihan pada tiap status.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 text-xs">
                {summary.byStatus.length === 0 ? (
                  <p className="text-muted-foreground">Belum ada tagihan pada periode ini.</p>
                ) : (
                  <ul className="space-y-2">
                    {summary.byStatus.map((s) => (
                      <li key={s.status} className="flex items-center justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {statusLabel(s.status)}{" "}
                          <span className="nums text-muted-foreground">
                            · {s.count.toLocaleString("id-ID")} tagihan
                          </span>
                        </span>
                        <span className="nums shrink-0 font-semibold">{formatIDR(s.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="border-border shadow-xs">
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="text-base font-semibold">Unduh laporan</CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                File berisi tagihan yang cocok dengan filter di atas.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 pt-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="gap-1.5 text-xs"
                  disabled={exportMutation.isPending || !customReady}
                  onClick={() => exportMutation.mutate("CSV")}
                >
                  <Download className="size-3.5" /> Unduh CSV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  disabled={exportMutation.isPending || !customReady}
                  onClick={() => exportMutation.mutate("PDF")}
                >
                  <Download className="size-3.5" /> Unduh PDF
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  disabled={exportMutation.isPending || !customReady}
                  onClick={() => exportMutation.mutate("XLS")}
                >
                  <Download className="size-3.5" /> Unduh Excel (.xls)
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Unduhan memuat maks 5.000 baris. Excel berupa SpreadsheetML (.xls) yang dibuka
                Microsoft Excel.
              </p>
            </CardContent>
          </Card>
        </>
      )}

      <Card className="border-border shadow-xs">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="text-base font-semibold">Riwayat unduhan</CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            File yang pernah kamu unduh dari Pusat Laporan.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4 text-xs">
          {downloads.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
              <span className="text-muted-foreground">Riwayat unduhan gagal dimuat.</span>
              <Button size="sm" variant="outline" onClick={() => void downloads.refetch()}>
                Coba lagi
              </Button>
            </div>
          ) : downloads.isLoading ? (
            <div className="space-y-2" aria-label="Memuat riwayat unduhan">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : downloads.data && !downloads.data.available ? (
            <p className="leading-relaxed text-muted-foreground">
              Riwayat unduhan belum tercatat. Jalankan migration{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">
                20261213050000_report_downloads.sql
              </code>{" "}
              di Supabase supaya riwayat tersimpan; unduhan tetap bisa dipakai.
            </p>
          ) : downloads.data && downloads.data.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="px-2 py-2 font-medium">Format</th>
                    <th className="px-2 py-2 font-medium">Periode</th>
                    <th className="px-2 py-2 font-medium">Rentang</th>
                    <th className="px-2 py-2 font-medium">Sumber</th>
                    <th className="px-2 py-2 font-medium">Baris</th>
                    <th className="px-2 py-2 font-medium">Waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {downloads.data.items.map((item) => (
                    <tr key={item.id} className="border-b border-border/60">
                      <td className="px-2 py-2 font-semibold">{item.format}</td>
                      <td className="px-2 py-2">{item.periodLabel || item.periodKind}</td>
                      <td className="nums px-2 py-2 text-muted-foreground">
                        {item.rangeStart} s.d. {item.rangeEnd}
                      </td>
                      <td className="px-2 py-2 text-muted-foreground">
                        {item.sourceFilter || "Semua sumber"}
                      </td>
                      <td className="nums px-2 py-2">
                        {item.rowCount.toLocaleString("id-ID")} dari{" "}
                        {item.totalRows.toLocaleString("id-ID")}
                        {item.truncated && (
                          <span className="font-medium text-warning"> (terpotong)</span>
                        )}
                      </td>
                      <td className="nums px-2 py-2 text-muted-foreground">
                        {formatDateTime(item.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-muted-foreground">Belum ada unduhan tercatat.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
