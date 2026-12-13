import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, DatabaseBackup, HelpCircle, ShieldCheck, XCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { getBackupOverviewAction } from "@/lib/ops.functions";

export const Route = createFileRoute("/_authenticated/dashboard/backup")({
  head: () => ({
    meta: [
      { title: "Backup & Pemulihan — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Riwayat backup harian, hasil verifikasi, dan prosedur pemulihan data FALYZX.",
      },
    ],
  }),
  component: BackupPage,
});

function formatBytes(bytes: number | null): string {
  if (bytes === null) return "Belum diukur";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function BackupPage() {
  const fetchOverview = useServerFn(getBackupOverviewAction);
  const overview = useQuery({
    queryKey: ["backup-overview"],
    queryFn: () => fetchOverview({}),
  });

  if (overview.isPending) {
    return (
      <div className="space-y-4" role="status" aria-label="Memuat backup">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (overview.isError) {
    return (
      <div
        className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center"
        role="alert"
      >
        <p className="text-sm font-semibold">Halaman backup gagal dimuat</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {overview.error instanceof Error
            ? overview.error.message
            : "Coba lagi sebentar lagi. Metadata backup platform hanya untuk admin global."}
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-3"
          onClick={() => void overview.refetch()}
        >
          Coba lagi
        </Button>
      </div>
    );
  }

  const data = overview.data;
  const latest = data.runs[0] ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Backup &amp; Pemulihan</h1>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
          Riwayat backup harian dari server. Halaman ini hanya menampilkan catatan backup, bukan
          isinya.
        </p>
      </div>

      {data.note && (
        <Alert>
          <DatabaseBackup className="size-4" />
          <AlertTitle>Riwayat backup</AlertTitle>
          <AlertDescription>{data.note}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Backup terakhir tercatat</CardDescription>
            <CardTitle className="text-base tabular-nums">
              {latest ? formatDateTime(latest.exportedAt) : "Belum ada catatan"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {latest?.fileName ?? "Nama file belum tercatat."}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Verifikasi integritas terakhir</CardDescription>
            <CardTitle className="flex items-center gap-2 text-base">
              {latest?.verified === true ? (
                <>
                  <CheckCircle2 className="size-4 text-success" /> Terverifikasi
                </>
              ) : latest?.verified === false ? (
                <>
                  <XCircle className="size-4 text-destructive" /> Gagal verifikasi
                </>
              ) : (
                <>
                  <HelpCircle className="size-4 text-muted-foreground" /> Belum diverifikasi
                </>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            File dibaca ulang dan jumlah barisnya dicocokkan saat backup dibuat.
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Jadwal dan retensi</CardDescription>
            <CardTitle className="text-base">{data.config.scheduleLabel}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Backup lebih tua dari {data.config.retentionDays} hari dihapus dari server.
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-primary-strong" />
            Konfigurasi backup
          </CardTitle>
          <CardDescription>{data.config.formatLabel}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-muted-foreground">Tabel yang dicadangkan:</p>
          <div className="flex flex-wrap gap-1.5">
            {data.config.tables.map((table) => (
              <Badge key={table} variant="outline" className="font-mono text-[11px]">
                {table}
              </Badge>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Skema database, akun login, dan file storage tidak ikut backup logis ini. Isi backup
            memuat data sensitif, jadi file-nya hanya bisa diakses admin server dan tidak pernah
            ditampilkan di web.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Riwayat backup</CardTitle>
          <CardDescription>
            Dari catatan server (indeks backup dan/atau tabel backup_runs).
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {data.runs.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Belum ada backup tercatat yang bisa ditampilkan.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {data.runs.map((run) => {
                const totalRows = Object.values(run.tableCounts).reduce((a, b) => a + b, 0);
                return (
                  <div
                    key={`${run.exportedAt}-${run.fileName ?? ""}`}
                    className="space-y-1.5 px-4 py-3 text-sm sm:px-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium tabular-nums">
                        {formatDateTime(run.exportedAt)}
                      </span>
                      {run.verified === true ? (
                        <Badge variant="outline" className="border-success/30 text-success">
                          Terverifikasi
                        </Badge>
                      ) : run.verified === false ? (
                        <Badge variant="outline" className="border-destructive/30 text-destructive">
                          Gagal verifikasi
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          Belum diverifikasi
                        </Badge>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {run.fileName ?? "Nama file tidak tercatat"} · {formatBytes(run.sizeBytes)} ·{" "}
                      {totalRows.toLocaleString("id-ID")} baris
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {Object.entries(run.tableCounts)
                        .map(([table, count]) => `${table}: ${count.toLocaleString("id-ID")}`)
                        .join(" · ") || "Jumlah baris per tabel belum tercatat."}
                      {run.skippedTables.length > 0 &&
                        ` · Dilewati (tabel belum ada): ${run.skippedTables.join(", ")}`}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prosedur pemulihan (restore)</CardTitle>
          <CardDescription>
            Restore adalah tindakan admin di server. Tidak ada tombol restore di web, supaya data
            tidak tertimpa dari halaman yang salah.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
            {data.restoreSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
