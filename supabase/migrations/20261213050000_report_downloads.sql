-- Batch A: riwayat unduhan Pusat Laporan (report_downloads).
-- Aman dijalankan ulang (idempotent). Kode aplikasi degrade gracefully
-- bila migration ini belum dijalankan: unduhan tetap jalan, riwayat
-- tampil "belum tercatat" di halaman Pusat Laporan.
--
-- Keamanan: tabel ini server-only. authenticated dan anon tidak diberi
-- akses sama sekali; riwayat dibaca dan ditulis lewat server function
-- service role dengan validasi kepemilikan merchant (ensureMerchant).
-- Tidak ada secret di tabel ini.

CREATE TABLE IF NOT EXISTS public.report_downloads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  format text NOT NULL CHECK (format IN ('CSV', 'PDF', 'XLS')),
  period_kind text NOT NULL CHECK (period_kind IN ('DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM')),
  period_label text CHECK (period_label IS NULL OR char_length(period_label) <= 100),
  range_start date,
  range_end date,
  source_filter text CHECK (source_filter IS NULL OR char_length(source_filter) <= 100),
  row_count integer NOT NULL CHECK (row_count >= 0),
  total_rows integer NOT NULL CHECK (total_rows >= 0),
  truncated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS report_downloads_merchant_created_idx
  ON public.report_downloads (merchant_id, created_at DESC);

ALTER TABLE public.report_downloads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_downloads FROM anon;
REVOKE ALL ON public.report_downloads FROM authenticated;
GRANT ALL ON public.report_downloads TO service_role;

-- Tidak ada policy untuk anon/authenticated: tanpa grant, PostgREST
-- dan realtime klien tidak bisa membaca atau menulis tabel ini.
