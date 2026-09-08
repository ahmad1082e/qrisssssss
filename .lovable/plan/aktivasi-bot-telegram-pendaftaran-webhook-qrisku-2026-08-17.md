# Aktivasi Bot Telegram & Pendaftaran Webhook Qrisku

TELEGRAM_BOT_TOKEN sudah tersimpan sebagai rahasia. Tujuannya: menghubungkan bot Telegram ke sistem Qrisku agar merchant menerima notifikasi invoice baru/lunas dan bisa konfirmasi manual lewat tombol Setujui/Tolak.

## Yang akan dikerjakan

1. **Amankan endpoint webhook Telegram**
   - Saat ini `src/routes/api/public/telegram/webhook.ts` memeriksa `TELEGRAM_WEBHOOK_SECRET` yang terpisah; kalau kosong, validasi dilewati.
   - Ganti dengan menghitung secret token secara deterministik dari `TELEGRAM_BOT_TOKEN` pakai SHA-256 (base64url), sehingga endpoint dan proses pendaftaran webhook selalu punya secret yang sama tanpa perlu env var tambahan.

2. **Buat fungsi pendaftaran webhook**
   - Tambah server function di `src/lib/telegram.functions.ts` (atau extend `src/lib/dashboard.functions.ts`) yang memanggil `setWebhook` ke Telegram Bot API.
   - URL webhook: `https://project--<id>-dev.lovable.app/api/public/telegram/webhook` untuk preview, atau origin publik yang tersedia.
   - Kirim `secret_token` hasil derivasi SHA-256 dan `allowed_updates: ["message", "callback_query"]`.
   - Sebelum `setWebhook`, panggil `getMe` untuk memastikan token valid dan menampilkan nama bot.

3. **Tambahkan tombol daftar webhook di dashboard Integrasi**
   - Di `src/routes/_authenticated/dashboard.integrations.tsx`, tambah tombol "Hubungkan bot Telegram".
   - Tombol memanggil server function pendaftaran, lalu menampilkan hasil (nama bot, ok/error) dan merefresh status workspace.
   - Jika bot sudah terhubung, tampilkan badge hijau dan nama bot dari `getMe`.

4. **Uji alur end-to-end**
   - Daftar webhook → kirim `/start <token>` dari bot ke merchant → simpan `telegram_chat_id` → kirim pesan tes "Bot aktif".
   - Pastikan notifikasi invoice baru dan tombol approve/reject sampai ke chat merchant.

## Yang tidak termasuk

- Membuat aplikasi Android penerus notifikasi (tetap pakai MacroDroid/Tasker/AutoResponder seperti dokumentasi yang sudah ada).
- Mengganti arsitektur pembayaran atau QRIS.

## Hasil akhir

Merchant bisa menautkan toko ke Telegram dan menerima notifikasi real-time; webhook terdaftar dengan aman menggunakan secret token yang diturunkan dari bot token.
