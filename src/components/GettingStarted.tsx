import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CheckCircle2, Circle } from "lucide-react";

import { listDevices } from "@/lib/devices.functions";
import { cn } from "@/lib/utils";

/*
 * Checklist panduan awal merchant. Status tiap langkah dari data asli:
 * QRIS tersimpan, perangkat Android terdaftar, aplikasi yang dipantau
 * dipilih manual di APK, tagihan pertama, pembayaran pertama berhasil.
 * Bila data perangkat tidak bisa dicek, langkah ditandai belum terdeteksi,
 * bukan dianggap selesai. Checklist tetap bisa dibuka lagi setelah selesai.
 */

type Step = {
  key: string;
  title: string;
  detail: string;
  done: boolean;
  unknown?: boolean;
  actionLabel: string;
  to: string;
};

export function GettingStarted({
  hasQris,
  totalTransactions,
  totalPaidCount,
}: {
  hasQris: boolean;
  totalTransactions: number | null;
  totalPaidCount: number | null;
}) {
  const fetchDevices = useServerFn(listDevices);
  const devicesQuery = useQuery({
    queryKey: ["devices"],
    queryFn: () => fetchDevices(),
    retry: false,
    staleTime: 30_000,
  });

  const devices = devicesQuery.data?.devices ?? [];
  const activeDevices = devices.filter((device) => !device.revokedAt);
  const devicesUnknown = devicesQuery.isError || devicesQuery.data?.available === false;
  const monitoredCount = activeDevices.reduce(
    (sum, device) => sum + (device.monitoredAppCount ?? 0),
    0,
  );

  const steps: Step[] = [
    {
      key: "account",
      title: "Akun dan toko dibuat",
      detail: "Kamu sudah masuk dan toko kamu tercatat.",
      done: true,
      actionLabel: "Lihat pengaturan",
      to: "/dashboard/settings",
    },
    {
      key: "qris",
      title: "Simpan QRIS toko",
      detail:
        "Tempel payload QRIS statis dari penyedia QRIS kamu. Ini yang diubah jadi tagihan dinamis.",
      done: hasQris,
      actionLabel: "Simpan QRIS",
      to: "/dashboard/qris",
    },
    {
      key: "device",
      title: "Hubungkan HP Android",
      detail:
        "Pasang aplikasi forwarder di HP toko, masuk dengan akun ini, dan izinkan akses notifikasi.",
      done: activeDevices.length > 0,
      unknown: devicesUnknown,
      actionLabel: "Lihat perangkat",
      to: "/dashboard/devices",
    },
    {
      key: "monitored",
      title: "Pilih aplikasi yang dipantau",
      detail:
        "Di aplikasi forwarder, pilih sendiri aplikasi pembayaran yang mau dipantau. Tidak ada aplikasi yang dipilih otomatis.",
      done: monitoredCount > 0,
      unknown: devicesUnknown,
      actionLabel: "Periksa perangkat",
      to: "/dashboard/devices",
    },
    {
      key: "first-invoice",
      title: "Buat tagihan percobaan",
      detail:
        "Buat satu tagihan nominal kecil, lalu bayar memakai QRIS-nya untuk memastikan alurnya jalan.",
      done: (totalTransactions ?? 0) > 0,
      unknown: totalTransactions === null,
      actionLabel: "Lihat transaksi",
      to: "/dashboard/transactions",
    },
    {
      key: "first-paid",
      title: "Periksa hasil transaksi",
      detail: "Pembayaran yang terverifikasi akan tampil berstatus Berhasil di daftar transaksi.",
      done: (totalPaidCount ?? 0) > 0,
      unknown: totalPaidCount === null,
      actionLabel: "Lihat transaksi",
      to: "/dashboard/transactions",
    },
  ];

  const doneCount = steps.filter((step) => step.done).length;
  const allDone = doneCount === steps.length;

  const list = (
    <ol className="space-y-1">
      {steps.map((step, index) => (
        <li
          key={step.key}
          className="flex items-start gap-3 rounded-md px-2 py-2.5 hover:bg-muted/60"
        >
          {step.done ? (
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
          ) : (
            <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "text-sm font-medium",
                step.done ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {index + 1}. {step.title}
              {step.done ? <span className="sr-only"> (selesai)</span> : null}
              {!step.done && step.unknown ? (
                <span className="ml-2 text-[11px] font-medium text-warning">belum bisa dicek</span>
              ) : null}
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{step.detail}</p>
          </div>
          {!step.done ? (
            <Link
              to={step.to}
              className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
            >
              {step.actionLabel}
              <ArrowRight className="size-3" aria-hidden="true" />
            </Link>
          ) : null}
        </li>
      ))}
    </ol>
  );

  if (allDone) {
    return (
      <details className="rounded-lg border border-border bg-card print:hidden">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
          Panduan awal selesai ({doneCount}/{steps.length}) — buka lagi bila perlu
        </summary>
        <div className="border-t border-border px-2 py-2">{list}</div>
      </details>
    );
  }

  return (
    <section
      aria-label="Panduan awal"
      className="rounded-lg border border-border bg-card print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Panduan awal</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Selesaikan langkah ini supaya pembayaran QRIS kamu bisa terverifikasi otomatis.
          </p>
        </div>
        <p className="text-xs font-semibold text-muted-foreground">
          <span className="nums">{doneCount}</span> dari{" "}
          <span className="nums">{steps.length}</span> selesai
        </p>
      </div>
      <div
        className="h-1 bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
        aria-label="Kemajuan panduan awal"
      >
        <div
          className="h-1 bg-primary transition-all"
          style={{ width: `${(doneCount / steps.length) * 100}%` }}
        />
      </div>
      <div className="px-2 py-2">{list}</div>
    </section>
  );
}
