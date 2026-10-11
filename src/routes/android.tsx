import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BatteryCharging, CheckCircle2, Download, Key, QrCode, ShieldCheck, Smartphone, TestTube, Zap } from "lucide-react";
import { APP_VERSION, APP_VERSION_CODE } from "@/lib/appVersion";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/android")({
  head: () => ({
    meta: [
      { title: "Factqris Gateway Forwarder — APK Android Notifikasi Otomatis" },
      {
        name: "description",
        content:
          "Panduan memasang APK Factqris Gateway Forwarder agar notifikasi DANA, GoPay, dan bank otomatis melunasi invoice QRIS.",
      },
      { property: "og:title", content: "Factqris Gateway Forwarder — APK Android" },
      {
        property: "og:description",
        content: "Pasang APK Android untuk konfirmasi pembayaran QRIS otomatis tanpa MacroDroid.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AndroidPage,
});

const steps = [
  {
    icon: Download,
    title: "1. Ambil File APK",
    body: "Source code aplikasi Android lengkap ada di folder android-app pada project ini. Anda dapat mengompilasi APK lewat Android Studio atau mengunduh hasil otomatis dari GitHub Actions.",
  },
  {
    icon: Smartphone,
    title: "2. Install di HP Android",
    body: "Pindahkan file app-release.apk ke smartphone Android Anda (OS Minimal Android 8.0+), buka file lalu izinkan penginstalan dari sumber tidak dikenal.",
  },
  {
    icon: Key,
    title: "3. Hubungkan ke Akun Gateway",
    body: "Buka aplikasi Factqris Forwarder. Anda dapat langsung menempelkan Kunci Gateway (Instan 1-klik tanpa password), memindai QR Pairing dari Dashboard, atau Login memakai Email & Password akun merchant Anda.",
  },
  {
    icon: ShieldCheck,
    title: "4. Izinkan Akses Notifikasi",
    body: "Tap tombol 'Izinkan Akses Notifikasi' di dalam aplikasi Android, lalu aktifkan sakelar izin untuk Factqris Forwarder.",
  },
  {
    icon: TestTube,
    title: "5. Tes Koneksi Server",
    body: "Tap 'Kirim Tes ke Server'. Jika log menampilkan respon TEST 200 OK, berarti aplikasi telah berhasil tersambung ke backend gateway.",
  },
  {
    icon: BatteryCharging,
    title: "6. Matikan Penghemat Baterai & Autostart",
    body: "Pilih Penggunaan Baterai 'Tidak Dibatasi (Unrestricted)' dan aktifkan 'Mulai Otomatis / Autostart' (terutama Xiaomi/Redmi, Oppo, Vivo, Samsung). Kunci aplikasi di Recent Apps agar notifikasi terbaca seketika meski HP terkunci.",
  },
];

function AndroidPage() {
  return (
    <main className="min-h-screen bg-background text-foreground py-12 px-4 selection:bg-emerald-500/20 selection:text-emerald-400">
      <div className="mx-auto max-w-4xl">
        <div className="flex items-center justify-between border-b border-border pb-6 mb-8">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="size-4" /> Kembali ke Beranda
          </Link>
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <QrCode className="size-4" />
            </span>
            <span className="font-semibold text-foreground text-sm tracking-tight">Factqris Gateway</span>
          </div>
        </div>

        <div className="space-y-4 text-center max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            Aplikasi Pendamping Android
          </span>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl text-foreground">
            Factqris Forwarder APK
          </h1>
          <p className="text-sm md:text-base text-muted-foreground leading-relaxed">
            Pengganti MacroDroid atau automasi manual. Aplikasi membaca notifikasi mutasi transaksi dari perbankan dan e-wallet di ponsel merchant secara lokal dan meneruskannya ke gateway server.
          </p>

          <div className="pt-2 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-border bg-muted/60 px-4 py-1.5 text-xs text-muted-foreground">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>Versi APK Sinkron:</span>
            <span className="font-mono font-semibold text-foreground">v{APP_VERSION}</span>
            <span className="text-muted-foreground/60">·</span>
            <span>versionCode {APP_VERSION_CODE}</span>
          </div>
        </div>

        <div className="mt-12 grid gap-4 md:grid-cols-2">
          {steps.map((s, idx) => (
            <Card key={s.title} className="rounded-2xl border border-border bg-card p-6 shadow-xs hover:border-emerald-500/30 transition-all duration-200">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <s.icon className="size-5" />
                  </span>
                  <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 font-semibold">LANGKAH 0{idx + 1}</span>
                </div>
                <h2 className="text-base font-semibold text-foreground">{s.title}</h2>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">{s.body}</p>
              </div>
            </Card>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border border-border bg-card p-6 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <Zap className="size-5" />
            </span>
            <div>
              <p className="font-semibold text-sm text-foreground">Siap Menggunakan APK Forwarder?</p>
              <p className="text-xs text-muted-foreground">Source code lengkap tersedia di folder <code className="font-mono bg-muted text-foreground px-1 py-0.5 rounded text-[11px]">android-app</code>.</p>
            </div>
          </div>
          <Button asChild className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-5 py-2.5 shadow-xs transition-colors shrink-0">
            <Link to="/auth">
              Buka Dashboard Merchant
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

