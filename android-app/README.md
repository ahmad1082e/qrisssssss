# Factqris Forwarder (APK Android)

App Android kecil yang membaca notifikasi aplikasi pembayaran (DANA, GoPay, OVO, bank)
dan meneruskannya ke endpoint Factqris `/api/public/ingest/notification`.
Ini pengganti MacroDroid/Automate — cukup pasang, login dengan akun website Factqris, izinkan akses notifikasi.

## Cara dapat file APK

### Opsi A — GitHub Actions (tanpa install apa pun)
1. Push repo ini ke GitHub.
2. Buka tab **Actions** → workflow **Build Android APK** → **Run workflow**.
3. Setelah selesai, unduh artifact **factqris-forwarder-apk** → berisi `app-release.apk`.
4. Pindahkan ke HP, install (izinkan "Install dari sumber tidak dikenal").

### Opsi B — Android Studio
1. Buka folder `android-app` di Android Studio.
2. Build → Build Bundle(s)/APK(s) → Build APK(s).

## Cara pakai di HP
1. Buka app **Factqris Forwarder**.
2. Login dengan **email & password akun website Factqris** (license key device dibuat otomatis oleh server).
3. Server URL biarkan default `https://qris-gateway-joy.lovable.app`.
4. Tap **Simpan Pengaturan**.
5. Tap **Izinkan Akses Notifikasi** → aktifkan Factqris Forwarder di daftar.
6. Tap **Kirim Tes ke Server** → harus muncul `TEST 200` di Log.
7. Matikan optimasi baterai untuk app ini agar tetap jalan di background.

Setelah itu setiap notifikasi pembayaran masuk akan otomatis dikirim dan invoice
yang nominalnya cocok langsung berubah menjadi **Lunas**.
