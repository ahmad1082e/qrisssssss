import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, BatteryCharging, CheckCircle2, Download, Key, QrCode, ShieldCheck, Smartphone, TestTube, Zap } from "lucide-react";
import { APP_VERSION, APP_VERSION_CODE } from "@/lib/appVersion";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
    title: "3. Login dengan Akun Merchant",
    body: "Buka aplikasi Factqris Forwarder, isi Email & Password akun merchant Factqris Gateway Anda, lalu tap Login. License Key akan dibuat dan dihubungkan secara otomatis.",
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
    title: "6. Matikan Optimasi Baterai",
    body: "Buka Pengaturan HP ➔ Baterai ➔ Factqris Forwarder ➔ Pilih 'Tidak Dibatasi (Unrestricted)' agar aplikasi aktif 24/7 di background.",
  },
];

function AndroidPage() {
  return (
    <main className="min-h-screen bg-background text-foreground selection:bg-emerald-500/20 selection:text-emerald-400 overflow-x-hidden relative bg-grid-pattern py-12 px-4">
      <div className="relative z-10 mx-auto max-w-4xl">
        <div className="flex items-center justify-between border-b-4 border-slate-950 dark:border-emerald-500 pb-6 mb-8">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-black text-slate-950 dark:text-slate-200 hover:text-emerald-500 transition-colors">
            <ArrowLeft className="size-4 stroke-[3]" /> Kembali ke Beranda
          </Link>
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-emerald-400 text-slate-950 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
              <QrCode className="size-5 stroke-[3]" />
            </span>
            <span className="font-display font-black text-slate-950 dark:text-white text-base">Factqris Gateway</span>
          </div>
        </div>

        <div className="space-y-4 text-center max-w-2xl mx-auto">
          <span className="neo-badge bg-emerald-400 text-slate-950">
            Aplikasi Pendamping Android
          </span>
          <h1 className="font-display text-4xl font-black tracking-tight md:text-5xl text-slate-950 dark:text-white">
            Factqris Forwarder APK
          </h1>
          <p className="font-medium text-slate-700 dark:text-slate-300 leading-relaxed">
            Pengganti MacroDroid/Automate. Aplikasi ini membaca notifikasi transaksi DANA, GoPay, OVO, ShopeePay, dan Bank di HP merchant lalu mengirimkannya ke server Factqris secara instan.
          </p>

          <div className="pt-2 inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border-3 border-slate-950 bg-amber-300 px-4 py-2 text-xs font-black text-slate-950 shadow-[3px_3px_0px_0px_#000]">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-slate-950 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-slate-950" />
            </span>
            Versi APK Sinkron: <span className="font-mono font-black text-slate-950">v{APP_VERSION}</span> (versionCode {APP_VERSION_CODE})
          </div>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {steps.map((s, idx) => (
            <Card key={s.title} className="neo-card-hover p-1 bg-card">
              <CardContent className="p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-emerald-400 text-slate-950 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
                    <s.icon className="size-5 stroke-[3]" />
                  </span>
                  <span className="font-mono text-xs text-slate-950 dark:text-emerald-400 font-black">STEP 0{idx + 1}</span>
                </div>
                <h2 className="font-display text-lg font-black text-slate-950 dark:text-white">{s.title}</h2>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300 leading-relaxed">{s.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border-4 border-slate-950 dark:border-emerald-400 bg-amber-300 text-slate-950 p-6 flex flex-col md:flex-row items-center justify-between gap-4 shadow-[6px_6px_0px_0px_#000]">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-950 text-amber-400 border-2 border-slate-950">
              <Zap className="size-5 stroke-[3]" />
            </span>
            <div>
              <p className="font-black text-sm text-slate-950">Siap Menggunakan APK Forwarder?</p>
              <p className="text-xs font-bold text-slate-900">Source code lengkap tersedia di folder <code className="font-mono bg-slate-950 text-emerald-400 px-1 py-0.5 rounded">android-app</code>.</p>
            </div>
          </div>
          <Button asChild className="neo-btn-emerald py-5">
            <Link to="/auth">
              Login Merchant Dashboard
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

