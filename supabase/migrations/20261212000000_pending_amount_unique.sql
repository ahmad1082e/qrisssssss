-- Partial unique index untuk mencegah dua invoice PENDING memiliki nominal akhir
-- (amount_final) yang sama pada satu merchant secara bersamaan (race condition).
-- CATATAN: Pembuatan index ini bisa gagal jika sudah terdapat data duplikat
-- (merchant_id, amount_final) dengan status = 'PENDING'. Bersihkan/kadaluwarsakan
-- duplikat PENDING tersebut terlebih dahulu sebelum menjalankan migration ini.

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_merchant_pending_amount_unique
  ON public.invoices (merchant_id, amount_final)
  WHERE status = 'PENDING';
