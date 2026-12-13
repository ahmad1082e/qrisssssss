import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, Download, HelpCircle, Smartphone } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { getUpdateCenterAction } from "@/lib/ops.functions";

export const Route = createFileRoute("/_authenticated/dashboard/updates")({
  head: () => ({
    meta: [
      { title: "Pembaruan — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Versi APK terbaru, catatan rilis, dan perangkat kamu yang perlu diperbarui.",
      },
    ],
  }),
  component: UpdatesPage,
});

function UpdatesPage() {
  const fetchCenter = useServerFn(getUpdateCenterAction);
  const center = useQuery({
    queryKey: ["update-center"],
    queryFn: () => fetchCenter({}),
  });

  if (center.isPending) {
    return (
      <div className="space-y-4" role="status" aria-label="Memuat pembaruan">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (center.isError) {
    return (
      <div
        className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center"
        role="alert"
      >
        <p className="text-sm font-semibold">Halaman pembaruan gagal dimuat</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {center.error instanceof Error ? center.error.message : "Coba lagi sebentar lagi."}
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => void center.refetch()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  const data = center.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Pembaruan</h1>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
          Versi APK terbaru dan keadaan perangkat toko kamu, dari heartbeat perangkat asli.
        </p>
      </div>

      {data.outdatedCount > 0 && (
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertTitle>
            {data.outdatedCount} perangkat memakai APK lebih lama dari v{data.latestVersion}
          </AlertTitle>
          <AlertDescription>
            Perbarui APK di HP forwarder supaya heartbeat dan sinkronisasi tetap cocok dengan
            server. Pembayaran yang sedang berjalan tidak berhenti hanya karena versi lama, selama
            di atas versi minimum v{data.minSupportedVersion}.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Versi APK terbaru</CardDescription>
            <CardTitle className="text-2xl tabular-nums">v{data.latestVersion}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Kode versi {data.latestVersionCode}. APK memeriksa versi lewat endpoint publik{" "}
            <span className="font-mono">{data.versionEndpoint}</span> yang tidak memuat data toko.
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Versi minimum yang didukung</CardDescription>
            <CardTitle className="text-2xl tabular-nums">v{data.minSupportedVersion}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Di bawah versi ini, perbarui APK sebelum memakai forwarder lagi.
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Perangkat perlu diperbarui</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{data.outdatedCount}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Dari {data.devices.length} perangkat tercatat toko kamu.
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Smartphone className="size-4 text-primary-strong" />
            Versi terpasang per perangkat
          </CardTitle>
          <CardDescription>
            Dari heartbeat terakhir tiap perangkat. Perangkat yang belum pernah mengirim versi
            ditandai belum diketahui, bukan dianggap terbaru.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {!data.devicesAvailable ? (
            <p className="p-6 text-sm text-muted-foreground">
              Data perangkat belum aktif: migration perangkat belum dijalankan, jadi versi terpasang
              belum bisa dibaca. Pemeriksaan versi di halaman ini tetap dari data server di atas.
            </p>
          ) : data.devices.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              Belum ada perangkat tercatat. Pasang APK forwarder lalu masuk dengan API key toko
              kamu.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {data.devices.map((device) => (
                <div
                  key={device.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{device.name ?? "Perangkat tanpa nama"}</p>
                    <p className="text-xs text-muted-foreground">
                      Terpasang:{" "}
                      {device.installedVersion ? `v${device.installedVersion}` : "belum diketahui"}
                      {device.lastSeenAt &&
                        ` · Terakhir terlihat ${formatDateTime(device.lastSeenAt)}`}
                      {device.revoked && " · Diputuskan dari dashboard"}
                    </p>
                  </div>
                  {device.state === "current" ? (
                    <Badge variant="outline" className="border-success/30 text-success">
                      <CheckCircle2 className="mr-1 size-3" /> Terbaru
                    </Badge>
                  ) : device.state === "outdated" ? (
                    <Badge variant="outline" className="border-warning/40 text-warning">
                      <AlertTriangle className="mr-1 size-3" /> Perlu diperbarui
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">
                      <HelpCircle className="mr-1 size-3" /> Belum diketahui
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Catatan rilis</CardTitle>
          <CardDescription>Dari riwayat rilis APK yang benar-benar diterbitkan.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {data.releaseNotes.map((release) => (
            <div key={release.version} className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold tabular-nums">v{release.version}</span>
                {release.version === data.latestVersion && (
                  <Badge variant="outline" className="border-primary/40 text-primary-strong">
                    Terbaru
                  </Badge>
                )}
                <span className="text-xs text-muted-foreground tabular-nums">
                  {release.date}
                  {release.versionCode !== null && ` · kode ${release.versionCode}`}
                </span>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {release.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          ))}
          <div className="border-t border-border pt-4">
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link to="/android">
                <Download className="size-3.5" />
                Unduh APK forwarder
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
