# Aturan repo FALYZX Gateway

- Jangan menulis ulang riwayat git yang sudah terbit: tidak ada force push,
  rebase, amend, atau squash atas commit yang sudah ter-push.
- Branch `main` harus selalu dalam keadaan build hijau. Produksi auto-deploy
  dari `main`, jadi sebelum push pastikan `npm run build` sukses dan tes
  lulus (`node --test tests/payment-sync.test.mjs tests/security-audit.test.mjs`).
- Jangan ubah identifier yang sudah terikat data/payload pengguna: header
  webhook `x-factqris-*`, `applicationId` `id.qrisku.forwarder`, nama
  database Android `factqris_forwarder.db`, dan alias keystore.
