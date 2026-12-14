import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, KeyRound, ShieldCheck, Smartphone } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getWorkspace, listSecurityActivity } from "@/lib/dashboard.functions";
import { listDevices } from "@/lib/devices.functions";
import { formatDateTime } from "@/lib/format";

/*
 * Pusat keamanan: hanya data nyata toko ini — perangkat Android yang
 * terhubung, API key aktif (prefix saja, bukan kunci asli), dan
 * aktivitas sensitif yang dicatat server di audit log. Daftar sesi
 * lain tidak tersedia dari penyedia auth, jadi tidak ditampilkan
 * seolah-olah ada; kontrol sesi memakai tombol keluar semua sesi.
 */

const ACTION_LABEL: Record<string, string> = {
  api_key_created: "API key dibuat",
  api_key_revoked: "API key dicabut",
  api_key_rotated: "API key dirotasi",
  app_login_key_issued: "Kunci masuk aplikasi Android diterbitkan",
  webhook_secret_rotated: "Secret webhook dirotasi",
  webhook_url_saved: "URL webhook disimpan",
  webhook_resent: "Webhook dikirim ulang manual",
  device_disconnected: "Perangkat Android diputuskan",
  device_restored: "Perangkat Android disambungkan lagi",
  invoice_marked_paid_manual: "Tagihan ditandai lunas manual",
  invoice_cancelled_manual: "Tagihan dibatalkan manual",
  qris_payload_changed: "QRIS toko diubah",
  team_invite_accepted: "Undangan tim diterima",
  team_member_role_changed: "Peran anggota tim diubah",
  subscription_plan_changed: "Paket langganan diubah",
  subscription_upgrade_requested: "Permintaan naik paket dibuat",
  support_ticket_created: "Tiket bantuan dibuat",
  support_ticket_state_changed: "Status tiket bantuan diubah",
};

export function SecurityCenter() {
  const fetchDevices = useServerFn(listDevices);
  const fetchWorkspace = useServerFn(getWorkspace);
  const fetchActivity = useServerFn(listSecurityActivity);

  const devicesQuery = useQuery({
    queryKey: ["devices"],
    queryFn: () => fetchDevices(),
    retry: false,
    staleTime: 30_000,
  });
  const workspaceQuery = useQuery({
    queryKey: ["workspace-security"],
    queryFn: () => fetchWorkspace({}),
    retry: false,
    staleTime: 30_000,
  });
  const activityQuery = useQuery({
    queryKey: ["security-activity"],
    queryFn: () => fetchActivity(),
    retry: false,
    staleTime: 30_000,
  });

  const activeDevices = (devicesQuery.data?.devices ?? []).filter((d) => !d.revokedAt);
  const devicesUnknown = devicesQuery.isError || devicesQuery.data?.available === false;
  const apiKey = workspaceQuery.data?.apiKey ?? null;

  return (
    <Card className="border-border bg-card shadow-xs">
      <CardHeader className="border-b border-border pb-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary-strong" aria-hidden="true" />
          <CardTitle className="text-base font-semibold">Pusat keamanan</CardTitle>
        </div>
        <CardDescription className="text-xs">
          Perangkat, API key, dan aktivitas sensitif toko kamu dari data yang tercatat di server.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 pt-5 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border p-3">
            <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Smartphone className="size-3.5" aria-hidden="true" />
              Perangkat Android terhubung
            </p>
            {devicesQuery.isPending ? (
              <Skeleton className="mt-2 h-6 w-16" />
            ) : devicesUnknown ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Status perangkat belum bisa dicek saat ini.
              </p>
            ) : (
              <>
                <p className="mt-1 text-xl font-bold nums">{activeDevices.length}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {activeDevices.length === 0
                    ? "Belum ada HP forwarder yang terhubung."
                    : activeDevices
                        .map(
                          (d) =>
                            `${d.deviceName || "Perangkat Android"} · terakhir aktif ${
                              d.lastSeenAt ? formatDateTime(d.lastSeenAt) : "belum pernah"
                            }`,
                        )
                        .join(" · ")}
                </p>
              </>
            )}
            <Link
              to="/dashboard/devices"
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
            >
              Kelola perangkat
              <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </div>

          <div className="rounded-lg border border-border p-3">
            <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <KeyRound className="size-3.5" aria-hidden="true" />
              API key aktif
            </p>
            {workspaceQuery.isPending ? (
              <Skeleton className="mt-2 h-6 w-16" />
            ) : workspaceQuery.isError ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Status API key belum bisa dicek saat ini.
              </p>
            ) : apiKey ? (
              <>
                <p className="mt-1 font-mono text-sm font-semibold">{apiKey.prefix}…</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {apiKey.label} · terakhir dipakai{" "}
                  {apiKey.lastUsedAt ? formatDateTime(apiKey.lastUsedAt) : "belum pernah"}. Kunci
                  asli hanya tampil sekali saat dibuat.
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">
                Belum ada API key aktif, atau peran akun kamu tidak bisa melihatnya.
              </p>
            )}
            <Link
              to="/dashboard/integrations"
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
            >
              Kelola API key dan webhook
              <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold">Aktivitas sensitif terakhir</p>
          {activityQuery.isPending ? (
            <div className="mt-2 space-y-2" role="status" aria-label="Memuat aktivitas">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ) : activityQuery.isError || activityQuery.data?.available === false ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Catatan aktivitas belum bisa dicek saat ini. Tindakan sensitif tetap dibatasi izin
              peran dan dicatat server bila tabel audit aktif.
            </p>
          ) : activityQuery.data.items.length === 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Belum ada aktivitas sensitif yang tercatat untuk toko kamu.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
              {activityQuery.data.items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <span className="font-medium">{ACTION_LABEL[item.action] ?? item.action}</span>
                  <span className="nums text-muted-foreground">
                    {formatDateTime(item.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Daftar sesi masuk lain tidak ditampilkan karena penyedia auth tidak menyediakannya. Bila
            kamu curiga akun dipakai orang lain, ganti password lalu pakai tombol keluar dari semua
            sesi di atas.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
