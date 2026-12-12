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
- **Bot Telegram**: pemberitahuan pembayaran dan pembuatan tagihan lewat Telegram
  (`@lyxegatewaybot`).
- **Laporan Penjualan**: ringkasan penjualan dan tanya jawab seputar transaksi
  toko kamu di dashboard.

Uang pembeli masuk ke QRIS toko kamu. FALYZX tidak menampung uang pembayaran.

---

## Pengembangan Lokal

Pastikan Node.js (>= 20) telah terpasang:

```sh
# Pasang dependensi
npm install

# Jalankan server development
npm run dev

# Jalankan testing suite
npm test

# Build untuk server produksi
npm run build:node
```
