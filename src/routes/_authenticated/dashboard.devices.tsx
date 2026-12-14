import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, RefreshCw, Smartphone, Unplug, PlugZap } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DEVICE_HEARTBEAT_INTERVAL_MINUTES,
  DEVICE_ONLINE_THRESHOLD_MINUTES,
  devicePresence,
} from "@/lib/device-shared";
import { disconnectDevice, listDevices, restoreDevice, type DeviceListItem } from "@/lib/devices.functions";
import { formatDateTime } from "@/lib/format";
import { guidedError } from "@/lib/user-error";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/devices")({
  head: () => ({
    meta: [
      { title: "Aplikasi Android — FALYZX GATEWAY" },
      {
        name: "description",
        content: "HP forwarder toko kamu: status online, versi APK, izin notifikasi, dan antrean.",
      },
    ],
  }),
  component: DevicesPage,
});

function relativeAgo(iso: string | null, now: number): string {
  if (!iso) return "belum pernah";
  const diffMs = now - new Date(iso).getTime();
  if (!Number.isFinite(diffMs)) return "belum pernah";
  if (diffMs < 60_000) return "baru saja";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

function PresenceBadge({ device, now }: { device: DeviceListItem; now: number }) {
  const presence = devicePresence(
    { lastSeenAt: device.lastSeenAt, revokedAt: device.revokedAt },
    new Date(now),
  );
  if (presence === "revoked") {
    return (
      <Badge variant="outline" className="border-destructive/30 bg-destructive/10 font-medium text-destructive">
        Diputuskan
      </Badge>
    );
  }
  if (presence === "online") {
    return (
      <Badge variant="outline" className="border-success/30 bg-success/10 font-medium text-success">
        Online
      </Badge>
    );
  }
  if (presence === "offline") {
    return (
      <Badge variant="outline" className="border-warning/30 bg-warning/10 font-medium text-warning">
        Offline
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-border bg-muted font-medium text-muted-foreground">
      Belum ada heartbeat
    </Badge>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-right text-xs font-medium nums">{value}</span>
    </div>
  );
}

function DevicesPage() {
  const queryClient = useQueryClient();
  const fetchDevices = useServerFn(listDevices);
  const disconnect = useServerFn(disconnectDevice);
  const restore = useServerFn(restoreDevice);

  const [confirmTarget, setConfirmTarget] = useState<{
    device: DeviceListItem;
    action: "disconnect" | "restore";
  } | null>(null);
  // Jam tampilan diperbarui berkala supaya status online/offline
  // dan "x menit lalu" tidak basi selama halaman terbuka.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const devicesQuery = useQuery({
    queryKey: ["devices"],
    queryFn: () => fetchDevices({}),
    // Tabel perangkat server-only, jadi halaman ini polling
    // (bukan realtime). Heartbeat APK sendiri ±15 menit sekali.
    refetchInterval: 20_000,
  });

  const actionMutation = useMutation({
    mutationFn: (input: { deviceId: string; action: "disconnect" | "restore" }) =>
      input.action === "disconnect"
        ? disconnect({ data: { deviceId: input.deviceId } })
        : restore({ data: { deviceId: input.deviceId } }),
    onSuccess: (_result, input) => {
      toast.success(
        input.action === "disconnect"
          ? "Perangkat diputuskan dan key forwarder-nya dicabut. HP itu harus login lagi untuk menyambung."
          : "Perangkat boleh menyambung lagi. Login ulang di APK HP itu untuk key baru.",
      );
      setConfirmTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["devices"] });
    },
    onError: (err) =>
      toast.error(err instanceof Error ? err.message : "Tindakan gagal. Coba lagi."),
  });

  const devices = devicesQuery.data?.devices ?? [];
  const available = devicesQuery.data?.available ?? true;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">Aplikasi Android</h1>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
            HP forwarder toko kamu. Online berarti heartbeat terakhir diterima server paling lama{" "}
            {DEVICE_ONLINE_THRESHOLD_MINUTES} menit lalu (APK mengirim tiap ±
            {DEVICE_HEARTBEAT_INTERVAL_MINUTES} menit).
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 border-border text-xs"
          onClick={() => void devicesQuery.refetch()}
          disabled={devicesQuery.isFetching}
        >
          <RefreshCw className={cn("size-3.5", devicesQuery.isFetching && "animate-spin")} />
          Muat ulang
        </Button>
      </div>

      {devicesQuery.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2" aria-label="Memuat daftar perangkat">
          <Skeleton className="h-52 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      ) : devicesQuery.isError ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Daftar perangkat gagal dimuat</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              {guidedError(devicesQuery.error, "Daftar perangkat gagal dimuat").detail} HP
              forwarder kamu tetap berjalan; yang gagal hanya tampilan daftarnya.
            </p>
            <Button variant="outline" size="sm" onClick={() => void devicesQuery.refetch()}>
              Coba lagi
            </Button>
          </AlertDescription>
        </Alert>
      ) : !available ? (
        <Alert>
          <AlertCircle className="size-4" />
          <AlertTitle>Fitur perangkat belum aktif</AlertTitle>
          <AlertDescription>
            Tabel perangkat belum ada di database. Jalankan migration{" "}
            <span className="font-mono text-xs">20261213040000_devices.sql</span> di Supabase SQL
            Editor, lalu buka APK forwarder di HP kamu supaya perangkatnya tercatat. Selama belum
            aktif, notifikasi pembayaran tetap diteruskan seperti biasa.
          </AlertDescription>
        </Alert>
      ) : devices.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Smartphone className="size-4" />
              Belum ada perangkat tercatat
            </CardTitle>
            <CardDescription>
              Buka APK FALYZX di HP forwarder kamu dan pastikan sudah masuk dengan API key toko
              ini. Perangkat muncul di sini setelah heartbeat pertamanya diterima server.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {devices.map((device) => (
            <Card key={device.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">
                      {device.deviceName ?? "HP forwarder"}
                    </CardTitle>
                    <CardDescription className="font-mono text-[11px]">
                      {device.deviceIdMasked}
                    </CardDescription>
                  </div>
                  <PresenceBadge device={device} now={now} />
                </div>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-border">
                  <DetailRow
                    label="Versi APK"
                    value={device.apkVersion ? `v${device.apkVersion}` : "belum dilaporkan"}
                  />
                  <DetailRow
                    label="Terakhir terlihat"
                    value={
                      device.lastSeenAt
                        ? `${relativeAgo(device.lastSeenAt, now)} · ${formatDateTime(device.lastSeenAt)}`
                        : "belum pernah"
                    }
                  />
                  <DetailRow
                    label="Aktivitas terakhir"
                    value={
                      device.lastActivityAt
                        ? `${relativeAgo(device.lastActivityAt, now)} · ${formatDateTime(device.lastActivityAt)}`
                        : "belum ada"
                    }
                  />
                  <DetailRow
                    label="Izin notifikasi"
                    value={
                      device.notificationPermission === null
                        ? "belum dilaporkan"
                        : device.notificationPermission
                          ? "Aktif"
                          : "Mati"
                    }
                  />
                  <DetailRow
                    label="Aplikasi dipantau"
                    value={
                      device.monitoredAppCount === null
                        ? "belum dilaporkan"
                        : `${device.monitoredAppCount} aplikasi`
                    }
                  />
                  <DetailRow
                    label="Antrean menunggu terkirim"
                    value={
                      device.pendingQueueCount === null
                        ? "belum dilaporkan"
                        : device.pendingQueueCount === 0
                          ? "Kosong, semua terkirim"
                          : `${device.pendingQueueCount} notifikasi`
                    }
                  />
                  {device.revokedAt ? (
                    <DetailRow label="Diputuskan pada" value={formatDateTime(device.revokedAt)} />
                  ) : null}
                </div>
                <div className="mt-4">
                  {device.revokedAt ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5 text-xs"
                      onClick={() => setConfirmTarget({ device, action: "restore" })}
                    >
                      <PlugZap className="size-3.5" />
                      Sambungkan lagi
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9 gap-1.5 border-destructive/30 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setConfirmTarget({ device, action: "disconnect" })}
                    >
                      <Unplug className="size-3.5" />
                      Putuskan akses
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={confirmTarget !== null} onOpenChange={(open) => !open && setConfirmTarget(null)}>
        <DialogContent className="rounded-xl border border-border bg-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {confirmTarget?.action === "disconnect"
                ? "Putuskan akses perangkat ini?"
                : "Sambungkan lagi perangkat ini?"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {confirmTarget?.action === "disconnect"
                ? `HP ${confirmTarget.device.deviceName ?? "forwarder"} (${confirmTarget.device.deviceIdMasked}) tidak bisa lagi mengirim heartbeat dan notifikasi pembayaran ke toko kamu, dan key forwarder HP itu dicabut (tidak bisa dilewati dengan mengganti identitas perangkat). Key perangkat lain tetap berlaku.`
                : `HP ${confirmTarget?.device.deviceName ?? "forwarder"} (${confirmTarget?.device.deviceIdMasked}) boleh menyambung lagi, tapi key lamanya sudah dicabut. Login ulang di APK HP itu untuk mendapat key baru.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirmTarget(null)}>
              Batal
            </Button>
            <Button
              size="sm"
              variant={confirmTarget?.action === "disconnect" ? "destructive" : "default"}
              disabled={actionMutation.isPending || !confirmTarget}
              onClick={() =>
                confirmTarget &&
                actionMutation.mutate({
                  deviceId: confirmTarget.device.id,
                  action: confirmTarget.action,
                })
              }
            >
              {actionMutation.isPending
                ? "Memproses…"
                : confirmTarget?.action === "disconnect"
                  ? "Ya, putuskan akses"
                  : "Ya, sambungkan lagi"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
