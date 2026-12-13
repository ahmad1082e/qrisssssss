import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard, History, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import {
  changeSubscriptionPlan,
  getSubscriptionPage,
} from "@/lib/subscription.functions";
import {
  PLAN_IDS,
  PLAN_MONTH_OPTIONS,
  PLANS,
  usagePercent,
  type PlanId,
} from "@/lib/subscription-shared";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/subscription")({
  head: () => ({
    meta: [
      { title: "Paket — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Paket Free, Pro, dan Business dengan batas perangkat dan kuota API toko kamu.",
      },
    ],
  }),
  component: SubscriptionPage,
});

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";

function UsageBar({
  label,
  used,
  limit,
  note,
}: {
  label: string;
  used: number | null;
  limit: number;
  note: string;
}) {
  const percent = used === null ? null : usagePercent(used, limit);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {used === null
            ? "Belum tercatat"
            : `${used.toLocaleString("id-ID")} dari ${limit.toLocaleString("id-ID")}`}
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded bg-muted"
        role="progressbar"
        aria-valuenow={percent ?? undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={cn(
            "h-full rounded bg-primary",
            percent !== null && percent >= 100 && "bg-destructive",
          )}
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function SubscriptionPage() {
  const queryClient = useQueryClient();
  const [plan, setPlan] = useState<PlanId>("pro");
  const [months, setMonths] = useState<number>(1);
  const [note, setNote] = useState("");

  const fetchPage = useServerFn(getSubscriptionPage);
  const page = useQuery({
    queryKey: ["subscription-page"],
    queryFn: () => fetchPage(),
  });

  const runChange = useServerFn(changeSubscriptionPlan);
  const changeMutation = useMutation({
    mutationFn: () =>
      runChange({
        data: {
          plan,
          months: plan === "free" ? undefined : (months as 1 | 3 | 6 | 12),
          note: note.trim() || undefined,
        },
      }),
    onSuccess: (res) => {
      toast.success(`Paket toko sekarang ${res.planLabel}.`);
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["subscription-page"] });
    },
    onError: (err: Error) => toast.error(err.message || "Paket gagal diubah."),
  });

  if (page.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (page.isError || !page.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Paket gagal dimuat</AlertTitle>
        <AlertDescription>
          {page.error instanceof Error
            ? page.error.message
            : "Terjadi kesalahan. Coba muat ulang halaman."}
        </AlertDescription>
      </Alert>
    );
  }

  const data = page.data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Paket</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Paket {data.storeName}: <span className="font-medium text-foreground">{data.planLabel}</span>
          {data.periodEnd ? `, masa aktif sampai ${formatDateTime(data.periodEnd)}` : ""}
          {!data.explicit ? " (bawaan, belum ditetapkan)" : ""}
        </p>
      </div>

      {!data.available ? (
        <Alert>
          <CreditCard className="size-4" />
          <AlertTitle>Fitur paket belum aktif penuh</AlertTitle>
          <AlertDescription>
            Jalankan migration{" "}
            <code className="font-mono text-xs">
              20261213070000_merchant_subscriptions.sql
            </code>{" "}
            di Supabase SQL Editor untuk menetapkan paket dan mencatat riwayatnya.
            Pemakaian di bawah tetap dihitung dari data asli.
          </AlertDescription>
        </Alert>
      ) : null}

      {data.expired ? (
        <Alert>
          <CreditCard className="size-4" />
          <AlertTitle>Masa aktif paket berbayar sudah lewat</AlertTitle>
          <AlertDescription>
            Toko kamu sekarang memakai batas Free. Perangkat yang sudah terdaftar tetap
            jalan; penambahan perangkat baru mengikuti batas Free sampai paket
            diperpanjang.
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pemakaian bulan ini</CardTitle>
          <CardDescription>
            Kuota API dihitung dari tagihan yang dibuat bulan kalender berjalan (WIB),
            tidak termasuk sandbox. Batas perangkat menolak penambahan perangkat baru di
            atas batas; perangkat lama tidak dimatikan.
            {!data.explicit
              ? " Kuota API mulai ditegakkan setelah paket ditetapkan pemilik atau admin, supaya API yang sudah jalan tidak terputus."
              : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-2">
          <UsageBar
            label="Perangkat aktif"
            used={data.usage.activeDevices}
            limit={data.limits.maxDevices}
            note={
              data.usage.activeDevices === null
                ? "Tabel perangkat belum aktif, jumlah perangkat belum tercatat."
                : `Batas paket ${data.planLabel}: ${data.limits.maxDevices} perangkat.`
            }
          />
          <UsageBar
            label="Kuota API bulan ini"
            used={data.usage.apiUsageThisMonth}
            limit={data.limits.apiQuotaPerMonth}
            note={`Batas paket ${data.planLabel}: ${data.limits.apiQuotaPerMonth.toLocaleString("id-ID")} tagihan per bulan.`}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_IDS.map((id) => {
          const item = PLANS[id];
          const current = data.plan === id;
          return (
            <Card key={id} className={cn(current && "border-primary")}>
              <CardHeader>
                <CardTitle className="flex items-center justify-between text-base">
                  {item.label}
                  {current ? (
                    <span className="text-xs font-medium text-primary-strong">
                      Paket sekarang
                    </span>
                  ) : null}
                </CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                <p className="flex items-center gap-2">
                  <Smartphone className="size-4 text-muted-foreground" />
                  {item.maxDevices} perangkat
                </p>
                <p className="tabular-nums">
                  {item.apiQuotaPerMonth.toLocaleString("id-ID")} tagihan API per bulan
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {data.available && data.canManage ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ubah paket</CardTitle>
            <CardDescription>
              Pembayaran paket dicatat manual untuk sekarang. Isi catatan pembayaran
              (mis. transfer tanggal berapa) supaya riwayatnya jelas. Tidak ada tagihan
              otomatis dari halaman ini.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-3 sm:grid-cols-[1fr_160px_1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                changeMutation.mutate();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="plan-select">Paket baru</Label>
                <select
                  id="plan-select"
                  className={selectClass}
                  value={plan}
                  onChange={(e) => setPlan(e.target.value as PlanId)}
                >
                  {PLAN_IDS.map((id) => (
                    <option key={id} value={id}>
                      {PLANS[id].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-months">Masa aktif</Label>
                <select
                  id="plan-months"
                  className={selectClass}
                  value={months}
                  disabled={plan === "free"}
                  onChange={(e) => setMonths(Number(e.target.value))}
                >
                  {PLAN_MONTH_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m} bulan
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="plan-note">Catatan pembayaran manual</Label>
                <Input
                  id="plan-note"
                  placeholder="Mis. transfer 13 Des 2026"
                  maxLength={300}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={changeMutation.isPending}>
                {changeMutation.isPending ? "Menyimpan..." : "Tetapkan paket"}
              </Button>
            </form>
            {data.paymentNote ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Catatan pembayaran terakhir: {data.paymentNote}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="size-4" /> Riwayat perubahan paket
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!data.historyAvailable ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Riwayat belum tercatat karena migration paket belum dijalankan.
            </p>
          ) : data.history.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Belum ada perubahan paket yang tercatat.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {data.history.map((item) => (
                <li key={item.id} className="py-3 text-sm">
                  <p className="font-medium">
                    {item.fromPlan ? `${PLANS[item.fromPlan].label} ke ` : ""}
                    {PLANS[item.toPlan].label}
                    {item.months ? ` (${item.months} bulan)` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(item.createdAt)}
                    {item.changedByEmail ? ` oleh ${item.changedByEmail}` : ""}
                    {item.periodEnd
                      ? ` — aktif sampai ${formatDateTime(item.periodEnd)}`
                      : ""}
                    {item.note ? ` — ${item.note}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
