# QRIS Statis → Gateway Otomatis (model Casaku) + Notifikasi Telegram

Membangun platform yang mengubah **satu QRIS statis milik merchant** menjadi sistem pembayaran otomatis: setiap order dapat QR dengan nominal terkunci, pembayaran masuk dikonfirmasi otomatis, lalu merchant dapat notifikasi Telegram + webhook ke sistemnya.

Ini menggantikan arah Midtrans yang dibuat sebelumnya (file Midtrans dihapus), karena modelnya berbeda: dana masuk langsung ke rekening merchant, tanpa potongan gateway.

## Cara kerja (yang jujur secara teknis)

QRIS statis bisa diubah jadi QRIS dinamis murni lewat perhitungan (tambah nominal + hitung ulang checksum) — ini tidak perlu izin siapa pun dan hasilnya QR asli yang bisa discan semua e-wallet/bank.

Yang tidak bisa dilakukan dari website: mengetahui sendiri kapan uang masuk. Karena itu konfirmasi datang dari **sumber notifikasi**, sama seperti Casaku:

```text
Pembeli scan QR (nominal terkunci)
        v
Uang masuk ke rekening/e-wallet merchant
        v
Notifikasi masuk di HP Android merchant
        v
Forwarder (app notifikasi / MacroDroid / Tasker) kirim ke
POST /api/public/ingest/notification  (pakai License Key)
        v
Sistem cocokkan nominal + waktu -> order LUNAS
        v
Notifikasi Telegram ke merchant  +  webhook ke sistem merchant
```

Karena nominal setiap order dibuat unik (ditambah kode unik 3 digit, mis. Rp 150.317), pencocokan jadi akurat dan tidak tertukar antar order.

Selain jalur otomatis, tersedia **konfirmasi manual via tombol di Telegram** (Setujui / Tolak) untuk kasus notifikasi tidak terbaca — jadi sistem tetap jalan sejak hari pertama walaupun forwarder belum dipasang.

## Halaman yang dibuat

| Halaman | Isi |
| --- | --- |
| `/` (landing) | Hero "Ubah QRIS Statis Jadi Otomatis", cara kerja 4 langkah, fitur, perbandingan vs gateway konvensional, harga, CTA daftar |
| `/auth` | Daftar & masuk merchant (email/password + Google) |
| `/dashboard` | Ringkasan: transaksi hari ini, total masuk, tingkat sukses, transaksi terbaru |
| `/dashboard/qris` | Tempel/isi payload QRIS statis, preview QR, validasi checksum, simpan |
| `/dashboard/transactions` | Daftar transaksi + filter status, detail, aksi tandai lunas manual |
| `/dashboard/integrations` | License Key, Webhook Secret & URL, koneksi Telegram, contoh request API |
| `/dashboard/settings` | Nama toko, kode unik nominal on/off, masa berlaku QR |
| `/pay/$invoiceRef` | Halaman bayar publik: QR dinamis, nominal, hitung mundur, status auto-refresh, tombol "Sudah bayar" |
| `/docs` | Dokumentasi API: buat invoice, cek status, format webhook |

## Alur uang & status

Status order: `PENDING` → `PAID` / `EXPIRED` / `FAILED`. QR kedaluwarsa otomatis (default 15 menit). Order PAID mengirim webhook bertanda tangan HMAC ke URL merchant dengan retry, dan pesan Telegram.

## Detail teknis

**Database (tabel baru, RLS per-merchant + GRANT):**
- `merchants` — profil toko, payload QRIS statis, kode unik on/off, masa berlaku QR
- `api_keys` — license key (hash), webhook secret, webhook URL, status aktif
- `invoices` — ref, nominal dasar, nominal final (unik), payload QR dinamis, status, kedaluwarsa, waktu bayar
- `notification_events` — raw notifikasi masuk, nominal terparse, hasil pencocokan
- `webhook_deliveries` — percobaan kirim, status, response
- `telegram_links` — chat id merchant, token penautan
- `user_roles` + `has_role()` — sudah ada dari migrasi sebelumnya, dipakai untuk admin

**Kode:**
- `src/lib/qris.ts` — parser & builder EMVCo TLV: ubah tag 01 (statis→dinamis), set tag 54 nominal, hitung CRC16-CCITT tag 63, validasi payload. Unit test untuk beberapa contoh payload.
- `src/lib/qris-image.ts` — render QR di client (`qrcode` npm), tombol download PNG
- `src/lib/invoices.server.ts` — buat invoice, alokasi nominal unik, kedaluwarsa, tandai lunas idempoten
- `src/lib/matching.server.ts` — parse teks notifikasi (GoPay/DANA/OVO/ShopeePay/BCA/Mandiri/BRI/BNI), cocokkan ke invoice PENDING
- `src/lib/telegram.server.ts` — kirim pesan + inline keyboard, verifikasi update
- `src/lib/webhooks.server.ts` — payload + signature HMAC SHA-256, retry
- `src/lib/*.functions.ts` — server functions untuk dashboard (auth via `requireSupabaseAuth`) dan halaman bayar publik
- `src/routes/api/public/ingest/notification.ts` — endpoint forwarder, auth License Key, rate-limited
- `src/routes/api/public/telegram/webhook.ts` — callback tombol Setujui/Tolak, verifikasi secret token
- `src/routes/api/public/invoices.ts` — REST API untuk merchant: `POST` buat invoice, `GET` cek status, auth License Key
- Cron pg_cron menandai invoice kedaluwarsa tiap 5 menit

**Rahasia yang dibutuhkan:** `TELEGRAM_BOT_TOKEN` (dari @BotFather). Webhook secret & license key dibuat sistem, bukan input manual.

**Desain:** gelap-netral dengan aksen hijau-teal, kartu bersih, mobile-first, tipografi tebal berjarak rapat — nuansa produk SaaS pembayaran, bukan template generik.

## Yang tidak termasuk

Aplikasi Android pembaca notifikasi tidak bisa dibuat di sini. Sebagai gantinya dokumentasi menjelaskan cara memakai app forwarder notifikasi yang sudah ada (atau MacroDroid/Tasker) untuk mengirim ke endpoint ingest — plus jalur konfirmasi Telegram manual.
