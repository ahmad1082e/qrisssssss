# File Unduhan Source Code Qrisku (Website + APK)

## Hasil verifikasi (sudah dicek)
- `public/download/qrisku-website-source.zip` (231 KB) — ADA dan bisa diakses (HTTP 200).
- `public/download/qrisku-android-source.zip` (11 KB) — ADA dan bisa diakses (HTTP 200).
- Halaman `/download` — SUDAH JALAN (HTTP 200), berisi tombol unduh kedua ZIP + panduan deploy Vercel.

Masalahnya hanya satu: **file ini belum pernah di-publish ke situs live**, jadi di https://qris-gateway-joy.lovable.app belum muncul.

## Rencana

1. Tambahkan link **"Unduh Source Code"** agar gampang ditemukan:
   - Tombol di halaman beranda (`/`) menuju `/download`.
   - Item menu di navigasi dashboard menuju `/download`.
2. Publish ulang website agar halaman `/download` dan kedua file ZIP live.

## Setelah publish, cara download

- Buka **https://qris-gateway-joy.lovable.app/download**
- Klik salah satu tombol:
  - `qrisku-website-source.zip` → source website, siap deploy ke Vercel (panduan ada di halaman + file `DEPLOY_VERCEL.md` di dalam ZIP).
  - `qrisku-android-source.zip` → project Android Studio untuk APK Qrisku Forwarder v1.2.0.
- Atau langsung:
  - `https://qris-gateway-joy.lovable.app/download/qrisku-website-source.zip`
  - `https://qris-gateway-joy.lovable.app/download/qrisku-android-source.zip`

## Teknis
- File yang diubah: `src/routes/index.tsx` (tambah tombol), `src/routes/_authenticated/dashboard.tsx` (tambah item nav). Tidak ada perubahan logika backend.
- `vercel.json` sudah ada, jadi ZIP website bisa langsung di-import ke Vercel (Framework Preset: Other).
