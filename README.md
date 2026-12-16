# FALYZX GATEWAY

QRIS toko kamu, sekarang bisa cek pembayaran sendiri.

FALYZX membuat QR dinamis dari QRIS statis yang sudah kamu punya. Setiap tagihan
mendapat nominal yang sudah terisi ditambah kode unik. Aplikasi Android FALYZX
membaca notifikasi pembayaran masuk di HP toko, lalu tagihan ditandai lunas dan
sistem kamu menerima kabar lewat webhook.

Tanpa biaya tambahan dari FALYZX. MDR dan jadwal pencairan mengikuti penyedia QRIS kamu.

**Live Gateway**: https://falyzxgateway.foxcloud.my.id

---

## Isi project

- **Web**: dashboard merchant, halaman pembayaran QRIS, dokumentasi API, dan
  halaman status layanan.
- **Aplikasi Android** (`android-app/`): membaca notifikasi pembayaran masuk
  dari aplikasi bank dan e-wallet, lalu meneruskannya ke server.
- **REST API & webhook**: membuat tagihan lewat API dan menerima kiriman data
  saat tagihan lunas, dilengkapi tanda tangan HMAC-SHA256.
- **Bot Telegram**: pemberitahuan tagihan dan pembayaran lunas ke chat toko
  (`@lyxegatewaybot`). Tagihan dibuat dari dashboard atau REST API, bukan
  dari Telegram.
- **Laporan Penjualan**: ringkasan penjualan dan tanya jawab seputar transaksi
  toko kamu di dashboard.

Uang pembeli masuk ke QRIS toko kamu. FALYZX tidak menampung uang pembayaran.

---

## Pengembangan Lokal

Pastikan Node.js (>= 22) telah terpasang:

```sh
# Pasang dependensi
npm install

# Jalankan server development
npm run dev

# Jalankan testing suite (semua tests/*.test.mjs)
npm test

# Cek tipe
npm run typecheck

# Build untuk server produksi
npm run build:node
```

---

## Operasional server produksi

Script cron di folder `scripts/` membaca `.env` aplikasi di server dan tidak
pernah mencetak nilai secret:

- `scripts/falyzx-backup.mjs` — backup logis harian tabel penting Supabase ke
  `/var/backups/falyzx` (folder 0700, file 0600, retensi 14 hari). Isinya
  sensitif, jangan masuk repo. Cek file backup:
  `node scripts/falyzx-backup.mjs --verify <file.json.gz>`.
- `scripts/falyzx-status-probe.mjs` — probe status tiap 5 menit, dicatat ke
  `/var/lib/falyzx/status-history.jsonl` dan ditampilkan sebagai riwayat asli
  di halaman `/status`.
- `scripts/falyzx-notification-retention.mjs` — retensi teks mentah
  notifikasi: `raw_text` di `notification_events` yang lebih tua dari 90
  hari diganti placeholder (baris dan metadata tetap, baris audit `AUDIT_*`
  tidak disentuh). Cek tanpa menghapus:
  `node scripts/falyzx-notification-retention.mjs --dry-run`.
- `scripts/falyzx-webhook-worker.mjs` — mengirim ulang webhook merchant yang
  gagal dari antrean `public.webhook_outbox` dengan backoff (1 menit sampai
  24 jam, maksimal 8 percobaan worker). Butuh migration
  `supabase/migrations/20261213000000_webhook_outbox.sql` dijalankan di
  Supabase; sebelum itu webhook tetap dikirim 3 kali langsung seperti biasa.

Contoh cron di server produksi (path aplikasi menyesuaikan):

```cron
17 2 * * * cd /var/www/falyzxgateway && /usr/bin/node scripts/falyzx-backup.mjs >> /var/log/falyzx-backup.log 2>&1
*/5 * * * * cd /var/www/falyzxgateway && /usr/bin/node scripts/falyzx-status-probe.mjs >> /var/log/falyzx-status-probe.log 2>&1
* * * * * cd /var/www/falyzxgateway && /usr/bin/node scripts/falyzx-webhook-worker.mjs >> /var/log/falyzx-webhook-worker.log 2>&1
47 2 * * * cd /var/www/falyzxgateway && /usr/bin/node scripts/falyzx-notification-retention.mjs >> /var/log/falyzx-notification-retention.log 2>&1
```

## Database & migration

Instalasi baru di database kosong: jalankan `schema.sql` sekali di Supabase
SQL Editor. Database yang sudah berjalan: jangan jalankan `schema.sql`;
jalankan file `supabase/migrations/*.sql` yang belum diterapkan, berurutan
dari nama terkecil. Migration terbaru `20261214000000_audit_hardening.sql`
menambah scope/environment API key dan tabel persistensi; kode tetap jalan
sebelum migration itu (scope diturunkan dari prefix/label key di server),
tapi jalankan supaya kolom dan tabelnya resmi ada.

Env lengkap ada di `.env.example` (termasuk `GEMINI_API_KEY` untuk Joy AI
dan `TELEGRAM_WEBHOOK_SECRET` yang wajib untuk webhook Telegram).
