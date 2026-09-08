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
      {/* Background glow */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute top-10 left-1/2 -translate-x-1/2 size-[600px] rounded-full bg-emerald-500/10 blur-[150px] glow-pulse" />
      </div>

      <div className="relative z-10 mx-auto max-w-4xl">
        <div className="flex items-center justify-between border-b border-border/60 pb-6 mb-8">
          <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-emerald-400 transition-colors">
            <ArrowLeft className="size-4" /> Kembali ke Beranda
          </Link>
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-xl brand-gradient text-emerald-950 shadow-md">
              <QrCode className="size-4 stroke-[2.5]" />
            </span>
            <span className="font-display font-bold text-foreground">Factqris Gateway</span>
          </div>
        </div>

        <div className="space-y-4 text-center max-w-2xl mx-auto">
          <Badge variant="outline" className="border-emerald-500/40 text-emerald-400">
            Aplikasi Pendamping Android
          </Badge>
          <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-5xl">
            Factqris Forwarder APK
          </h1>
          <p className="text-muted-foreground leading-relaxed">
            Pengganti MacroDroid/Automate. Aplikasi ini membaca notifikasi transaksi DANA, GoPay, OVO, ShopeePay, dan Bank di HP merchant lalu mengirimkannya ke server Factqris secara instan.
          </p>

          <div className="pt-2 inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            Versi APK Sinkron: <span className="font-mono text-emerald-200">v{APP_VERSION}</span> (versionCode {APP_VERSION_CODE})
          </div>
        </div>

        <div className="mt-12 grid gap-5 md:grid-cols-2">
          {steps.map((s, idx) => (
            <Card key={s.title} className="glass-panel-hover border-border/60 p-1">
              <CardContent className="p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    <s.icon className="size-5" />
                  </span>
                  <span className="font-mono text-xs text-muted-foreground font-bold">STEP 0{idx + 1}</span>
                </div>
                <h2 className="font-display text-lg font-bold text-foreground">{s.title}</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">{s.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border border-border/80 bg-card/60 backdrop-blur-md p-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Zap className="size-5" />
            </span>
            <div>
              <p className="font-bold text-sm text-foreground">Siap Menggunakan APK Forwarder?</p>
              <p className="text-xs text-muted-foreground">Source code lengkap tersedia di folder <code className="font-mono text-emerald-400">android-app</code>.</p>
            </div>
          </div>
          <Button asChild className="brand-gradient font-bold text-emerald-950 shadow-lg shadow-emerald-500/20">
            <Link to="/auth">
              Login Merchant Dashboard
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

