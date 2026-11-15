# FALYZX GATEWAY

Platform Pembayaran QRIS Dinamis Otomatis untuk merchant dan pengembang di Indonesia.
0% komisi transaksi, dana langsung ke rekening pribadi, verifikasi mutasi via Android Forwarder dan Webhook HMAC-SHA256.

**Live Gateway**: https://falyzxgateway.foxcloud.my.id

---

## Fitur Utama

- **QRIS Dinamis Otomatis**: Generate QRIS dinamis per invoice dengan 3 digit unik untuk identifikasi otomatis.
- **0% Potongan Komisi**: Uang pembayaran masuk 100% langsung ke rekening atau e-wallet Anda.
- **FALYZX Gateway APK**: Forwarder notifikasi mutasi cerdas untuk Android (DANA, GoPay, OVO, ShopeePay, BCA, Mandiri, BRI, BNI, Jago, SeaBank, Auralys).
- **FALYZX Intelligence**: Asisten AI terintegrasi untuk analitik performa transaksi bisnis merchant.
- **Bot Telegram**: Notifikasi mutasi instan dan pembuatan invoice otomatis melalui Telegram (`@lyxegatewaybot`).
- **REST API & Webhook HMAC-SHA256**: Integrasi mudah dengan sistem kasir, bot WhatsApp, dan website e-commerce.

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
