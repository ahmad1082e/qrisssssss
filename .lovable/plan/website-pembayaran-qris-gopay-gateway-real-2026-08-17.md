# Website Pembayaran QRIS / GoPay (Gateway Real)

Saya buat website checkout yang bisa menerima pembayaran nyata via QRIS dan GoPay menggunakan **Midtrans** (gateway resmi Indonesia, support QRIS + GoPay, mode Sandbox untuk tes dulu lalu Production).

## Yang akan dibangun

**1. Halaman utama (/)**
- Daftar produk/paket dengan harga (contoh awal: 3 paket top-up digital, bisa kamu ubah lewat admin)
- Tombol "Bayar" per produk

**2. Halaman checkout (/checkout/$orderId)**
- Form nama + email/nomor HP pembeli
- Pilih metode: QRIS atau GoPay
- QRIS: tampil gambar QR code + hitungan waktu kedaluwarsa
- GoPay: tombol "Buka aplikasi Gojek" (deeplink)
- Status pembayaran auto-refresh (polling tiap beberapa detik)

**3. Halaman status (/status/$orderId)**
- Sukses / pending / gagal / kedaluwarsa, dengan detail order

**4. Admin (/admin)**
- Login khusus admin
- Kelola produk (tambah/edit/hapus harga)
- Tabel semua transaksi + statusnya

**5. Backend pembayaran nyata**
- Membuat transaksi ke Midtrans Core API (`charge` dengan `payment_type: qris` / `gopay`)
- Webhook publik untuk notifikasi Midtrans, dengan verifikasi signature SHA-512 — hanya webhook yang boleh mengubah status jadi "paid" (tidak dari browser)
- Semua order & transaksi tersimpan di database

## Yang saya butuh darimu

Setelah rencana disetujui, saya minta 2 kunci dari dashboard Midtrans (Settings → Access Keys):
- `MIDTRANS_SERVER_KEY`
- `MIDTRANS_CLIENT_KEY`

Mulai pakai **Sandbox** dulu supaya bisa tes tanpa uang nyata. Untuk QRIS/GoPay produksi, akun Midtrans-mu perlu lolos verifikasi bisnis dan metode QRIS/GoPay diaktifkan oleh Midtrans.

## Soal Vercel

App ini otomatis online lewat tombol **Publish** di Lovable (domain `.lovable.app`, bisa disambung domain sendiri) — tidak perlu Vercel. Kalau tetap mau di Vercel: hubungkan project ke GitHub, lalu import repo-nya di Vercel dan isi environment variable yang sama. Perlu diingat webhook URL harus diarahkan ke domain yang aktif dipakai.

## Detail teknis

- **Backend**: Lovable Cloud diaktifkan (Postgres + auth). Tabel: `products`, `orders`, `payments`, `user_roles` (role admin terpisah, dengan fungsi `has_role` security definer). RLS: produk aktif boleh dibaca publik; order hanya bisa dibaca lewat token acak di URL atau oleh admin; insert/update status hanya dari server.
- **Server functions** (`createServerFn`): `createOrder`, `chargePayment`, `getOrderStatus` (baca aman via order token), plus fungsi admin yang diproteksi role.
- **Webhook**: server route `src/routes/api/public/midtrans-webhook.ts` — verifikasi `signature_key = sha512(order_id + status_code + gross_amount + serverKey)` sebelum memproses, idempotent terhadap notifikasi berulang.
- **Kredensial**: server key hanya dibaca di dalam handler server (`process.env`), tidak pernah masuk bundle browser.
- **Desain**: tema terang bersih dengan aksen hijau-teal khas pembayaran digital Indonesia, semua warna sebagai design token; kartu paket + halaman QR yang fokus dan mudah dibaca di HP.

## Urutan pengerjaan

1. Aktifkan Lovable Cloud + migrasi tabel & seed produk contoh
2. UI: home, checkout, status, admin
3. Integrasi Midtrans (charge QRIS/GoPay) + webhook + polling status
4. Minta kunci Midtrans Sandbox dan tes end-to-end
