import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { APP_VERSION, APP_VERSION_CODE } from "@/lib/appVersion";

import { Button } from "@/components/ui/button";
import { FalyzxBrand } from "@/components/FalyzxLogo";

export const Route = createFileRoute("/android")({
  head: () => ({
    meta: [
      { title: "Aplikasi Android FALYZX — Baca Notifikasi Pembayaran Masuk" },
      {
        name: "description",
        content:
          "Cara memasang aplikasi Android FALYZX di HP toko kamu agar notifikasi pembayaran masuk terbaca dan tagihan QRIS ditandai lunas.",
      },
      { property: "og:title", content: "Aplikasi Android FALYZX" },
      {
        property: "og:description",
        content: "Pasang aplikasi Android FALYZX di HP toko kamu, lalu izinkan akses notifikasi.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AndroidPage,
});

const steps = [
  {
    title: "Ambil file APK",
    body: "APK dibagikan oleh admin FALYZX untuk merchant terdaftar. Kode sumbernya ada di folder android-app pada repo project; hasil build resmi juga tersedia sebagai artefak GitHub Actions repo tersebut.",
  },
  {
    title: "Pasang di HP Android",
    body: "Pindahkan file app-release.apk ke HP Android kamu (Android 8.0 atau lebih baru), buka file-nya, lalu izinkan pemasangan dari sumber tidak dikenal bila diminta.",
  },
  {
    title: "Hubungkan ke akun kamu",
    body: "Buka aplikasi FALYZX, lalu masuk dengan email dan password akun dashboard kamu. Aplikasi menerima kunci perangkat dari server secara otomatis.",
  },
  {
    title: "Izinkan akses notifikasi",
    body: "Ketuk tombol izin akses notifikasi di aplikasi, lalu aktifkan sakelar untuk FALYZX Gateway. Aplikasi hanya membaca notifikasi pembayaran masuk; aplikasi tidak meminta username, password, atau PIN bank kamu.",
  },
  {
    title: "Tes koneksi ke server",
    body: "Ketuk Kirim Tes ke Server. Kalau log menampilkan respon TEST 200 OK, aplikasi kamu sudah tersambung ke server.",
  },
  {
    title: "Matikan penghemat baterai untuk aplikasi ini",
    body: "Pilih penggunaan baterai Tidak Dibatasi (Unrestricted) dan aktifkan mulai otomatis (autostart), terutama di Xiaomi/Redmi, Oppo, Vivo, dan Samsung. Kunci aplikasi di daftar aplikasi terakhir agar notifikasi tetap terbaca saat HP terkunci.",
  },
];

function AndroidPage() {
  return (
    <main className="min-h-screen bg-background px-4 py-12 text-foreground">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8 flex items-center justify-between border-b border-border pb-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> Kembali ke beranda
          </Link>
          <FalyzxBrand iconSize={28} />
        </div>

        <div className="max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight">Aplikasi Android FALYZX</h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            Aplikasi ini membaca notifikasi pembayaran masuk dari bank dan e-wallet di HP toko
            kamu, lalu meneruskannya ke server FALYZX supaya tagihan yang cocok ditandai lunas.
          </p>
          <p className="nums mt-4 text-sm text-muted-foreground">
            Versi APK saat ini: <span className="font-medium text-foreground">v{APP_VERSION}</span>{" "}
            (versionCode {APP_VERSION_CODE})
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Belum punya file APK?{" "}
            <Link to="/dashboard/support" className="font-medium text-primary-strong underline">
              Minta lewat tiket dukungan
            </Link>{" "}
            setelah masuk, atau ambil artefak build dari{" "}
            <a
              href="https://github.com/ahmad1082e/qrisssssss/actions"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary-strong underline"
            >
              GitHub Actions repo project
            </a>
            .
          </p>
        </div>

        <ol className="mt-10 divide-y divide-border border-y border-border">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4 py-5">
              <span className="nums flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
                {index + 1}
              </span>
              <div>
                <h2 className="text-base font-semibold">{step.title}</h2>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-10 flex flex-col gap-4 rounded-lg border border-border bg-card p-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-semibold">Sudah terpasang di HP toko kamu?</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Buka dashboard untuk membuat tagihan dan memeriksa status pembayaran.
            </p>
          </div>
          <Button
            asChild
            className="shrink-0 rounded-md bg-primary px-5 py-3 font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Link to="/auth">Buka dashboard</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
