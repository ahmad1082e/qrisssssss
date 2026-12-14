# FALYZX Gateway (APK Android)

Aplikasi Android cerdas yang membaca notifikasi aplikasi pembayaran (DANA, GoPay, OVO, ShopeePay, bank, Auralys)
dan meneruskannya ke server FALYZX Gateway `/api/public/ingest/notification`.
Pengganti MacroDroid / automasi manual — cukup pasang, hubungkan akun dengan 1-klik / scan QR, dan izinkan akses notifikasi.

## Cara Mendapatkan File APK

### Opsi A — GitHub Actions (Otomatis)
1. Push repo ke GitHub.
2. Buka tab **Actions** → workflow **Build Android APK** → unduh artifact `app-release.apk`.
3. Pindahkan ke HP, install (izinkan "Install dari sumber tidak dikenal").

### Opsi B — Android Studio
1. Buka folder `android-app` di Android Studio.
2. Build → Build Bundle(s)/APK(s) → Build APK(s).

## Cara Pakai di HP
1. Buka aplikasi **FALYZX Gateway**.
2. Hubungkan perangkat:
   - Tempel **Kunci Gateway** (Instan 1-klik tanpa password), atau
   - Scan **QR Pairing** dari dashboard web, atau
   - Login dengan **email & password**.
3. Server URL default: `https://falyzxgateway.foxcloud.my.id`.
4. Tap **Izinkan Akses Notifikasi** → aktifkan FALYZX Gateway di daftar sistem.
5. Buka menu **Pilih Aplikasi** → **Pilih Aplikasi Terpasang** → centang aplikasi
   pembayaran yang kamu pakai → tap **Simpan pilihan**. Tidak ada aplikasi yang
   terpilih otomatis; tanpa langkah ini pembayaran tidak terdeteksi. Pilihan
   tersimpan permanen di HP dan bisa dihapus kapan pun dari menu yang sama.
6. Di **Beranda**, tap **Tes koneksi ke server** untuk memastikan HP bisa
   menghubungi server.
7. Matikan optimasi baterai (pilih Unrestricted / Tidak Dibatasi) agar notifikasi terbaca seketika meski layar mati.

## Release Signing

Untuk menghasilkan APK rilis yang ditandatangani dengan keystore produksi (bukan debug key), atur **GitHub Actions Secrets** berikut pada repositori:

- `ANDROID_KEYSTORE_BASE64` — isi file keystore `.jks` yang sudah di-encode ke Base64
- `ANDROID_KEYSTORE_PASSWORD` — password keystore
- `ANDROID_KEY_ALIAS` — alias key di dalam keystore
- `ANDROID_KEY_PASSWORD` — password key untuk alias tersebut

Cara umum membuat keystore dan mengubahnya menjadi Base64:

```bash
keytool -genkeypair -v -keystore release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias falyzx
base64 -w 0 release.jks
```

> **Peringatan:** Jangan pernah menaruh file `.jks`/`.keystore` atau password ke dalam repositori. Jika secrets di atas belum diset, build tetap berjalan dengan fallback **debug signing key** — namun APK debug-signed **tidak bisa** dipasang sebagai pembaruan di atas APK release-signed (dan sebaliknya) tanpa melakukan uninstall terlebih dahulu.
