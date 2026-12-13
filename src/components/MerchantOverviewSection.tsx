import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { History, KeyRound, Store } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, formatIDR } from "@/lib/format";
import { getMerchantOverviewAction } from "@/lib/ops.functions";
import { MEMBER_ROLE_LABELS } from "@/lib/team-shared";

/**
 * Ringkasan merchant di Pengaturan: profil, konfigurasi API tanpa
 * secret penuh, statistik 30 hari dari data asli, dan riwayat
 * aktivitas (audit log, pemilik/admin). Semua query server terfilter
 * merchant efektif.
 */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

export function MerchantOverviewSection() {
  const fetchOverview = useServerFn(getMerchantOverviewAction);
  const query = useQuery({
    queryKey: ["merchant-overview"],
    queryFn: () => fetchOverview({}),
  });

  if (query.isPending) {
    return (
      <div className="space-y-4" role="status" aria-label="Memuat ringkasan toko">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (query.isError) {
    return (
      <div
        className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-center"
        role="alert"
      >
        <p className="text-sm font-semibold">Ringkasan toko gagal dimuat</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {query.error instanceof Error ? query.error.message : "Coba lagi sebentar lagi."}
        </p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => void query.refetch()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  const { profile, api, stats, activity } = query.data;

  return (
    <div className="space-y-4">
      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="size-4 text-primary-strong" />
            Profil merchant
          </CardTitle>
          <CardDescription className="text-xs">
            Data toko yang sedang kamu buka. Role kamu di toko ini:{" "}
            {MEMBER_ROLE_LABELS[profile.myRole]}.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border pt-2">
          <Row label="Nama toko" value={profile.storeName} />
          <Row label="Nama merchant QRIS" value={profile.qrisMerchantName ?? "Belum tercatat"} />
          <Row label="QRIS statis" value={profile.hasQris ? "Terpasang" : "Belum dipasang"} />
          <Row
            label="Kode unik nominal"
            value={profile.uniqueCodeEnabled ? "Aktif" : "Tidak aktif"}
          />
          <Row label="Masa berlaku QR" value={`${profile.qrTtlMinutes} menit`} />
          <Row
            label="Bot Telegram"
            value={profile.telegramLinked ? "Terhubung" : "Belum terhubung"}
          />
          <Row
            label="Toko dibuat"
            value={profile.createdAt ? formatDateTime(profile.createdAt) : "Belum tercatat"}
          />
          <div className="flex flex-wrap items-baseline justify-between gap-2 py-1.5 text-sm">
            <span className="text-muted-foreground">Merchant ID</span>
            <span className="font-mono text-xs">{profile.merchantId}</span>
          </div>
        </CardContent>
      </Card>

      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="size-4 text-primary-strong" />
            Konfigurasi API
          </CardTitle>
          <CardDescription className="text-xs">
            Ringkasan tanpa secret penuh. Kelola key dan webhook di menu Developer &amp; API.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-3">
          {api === null ? (
            <p className="text-sm text-muted-foreground">
              Role kamu tidak melihat konfigurasi API toko ini.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-border">
                <Row label="API key aktif" value={String(api.activeKeys)} />
                <Row label="Key sandbox (csk_test_)" value={String(api.sandboxKeys)} />
                <Row
                  label="Webhook"
                  value={
                    api.webhookConfigured
                      ? `Terpasang${api.webhookHost ? ` ke ${api.webhookHost}` : ""}`
                      : "Belum dipasang"
                  }
                />
                <Row
                  label="Webhook secret"
                  value={api.hasWebhookSecret ? "Terpasang" : "Belum ada"}
                />
              </div>
              {api.keys.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {api.keys.map((key) => (
                    <Badge key={key.prefix} variant="outline" className="font-mono text-[11px]">
                      {key.label}: {key.prefix}…
                      {key.lastUsedAt ? ` · dipakai ${formatDateTime(key.lastUsedAt)}` : ""}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="text-base">Statistik toko ({stats.windowDays} hari)</CardTitle>
          <CardDescription className="text-xs">
            Dari tagihan produksi toko kamu; tagihan sandbox tidak dihitung. Tagihan menunggu tetap
            menunggu sampai pembayaran terverifikasi.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border pt-2">
          <Row label="Tagihan dibuat" value={stats.invoicesCreated.toLocaleString("id-ID")} />
          <Row label="Tagihan lunas" value={stats.paidCount.toLocaleString("id-ID")} />
          <Row label="Nominal lunas" value={formatIDR(stats.paidAmount)} />
          <Row
            label="Menunggu pembayaran sekarang"
            value={stats.pendingCount.toLocaleString("id-ID")}
          />
          <Row
            label="Perangkat tersambung"
            value={`${stats.devicesOnline} dari ${stats.devicesTotal}`}
          />
        </CardContent>
      </Card>

      <Card className="border-border bg-card shadow-xs">
        <CardHeader className="border-b border-border pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="size-4 text-primary-strong" />
            Riwayat aktivitas
          </CardTitle>
          <CardDescription className="text-xs">
            Tindakan sensitif di toko ini dari audit log.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-3">
          {!activity.visible ? (
            <p className="text-sm text-muted-foreground">
              Riwayat aktivitas hanya untuk pemilik dan admin toko.
            </p>
          ) : !activity.available ? (
            <p className="text-sm text-muted-foreground">
              Audit log belum aktif: migration audit log belum dijalankan, jadi aktivitas belum
              tercatat.
            </p>
          ) : activity.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Belum ada aktivitas sensitif tercatat untuk toko ini.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {activity.items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm"
                >
                  <span>{item.label}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatDateTime(item.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
