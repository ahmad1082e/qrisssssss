-- Batch C: operasional (simulator API, backup, maintenance).
-- Aman dijalankan ulang (idempotent). Kode aplikasi degrade gracefully
-- bila migration ini belum dijalankan: riwayat playground tetap di
-- browser, halaman Backup membaca indeks file server, dan banner
-- maintenance tidak tampil.
--
-- Keamanan: semua tabel server-only (service role saja). Body request
-- playground disimpan setelah field secret dibuang server-side.
-- backup_runs hanya metadata (nama file, ukuran, jumlah baris, hasil
-- verifikasi) — isi backup tidak pernah masuk database/web.
-- system_maintenance hanya diubah admin global (user_roles), diperiksa
-- server-side; bacanya lewat server function publik yang hanya
-- mengembalikan pengumuman aktif/terjadwal.

-- ============ api_request_logs (riwayat playground sandbox) ============
CREATE TABLE IF NOT EXISTS public.api_request_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('GET', 'POST')),
  endpoint text NOT NULL CHECK (char_length(endpoint) <= 120),
  -- Playground hanya sandbox; tidak ada baris live di tabel ini.
  environment text NOT NULL DEFAULT 'sandbox' CHECK (environment = 'sandbox'),
  status integer NOT NULL CHECK (status BETWEEN 100 AND 599),
  latency_ms integer CHECK (latency_ms IS NULL OR latency_ms >= 0),
  request_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS api_request_logs_merchant_created_idx
  ON public.api_request_logs (merchant_id, created_at DESC);

ALTER TABLE public.api_request_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.api_request_logs FROM anon;
REVOKE ALL ON public.api_request_logs FROM authenticated;
GRANT ALL ON public.api_request_logs TO service_role;

-- ============ backup_runs (metadata backup harian) ============
CREATE TABLE IF NOT EXISTS public.backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exported_at timestamptz NOT NULL,
  -- Nama file saja, bukan path server.
  file_name text CHECK (file_name IS NULL OR char_length(file_name) <= 160),
  size_bytes bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
  table_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  skipped_tables jsonb NOT NULL DEFAULT '[]'::jsonb,
  verified boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exported_at)
);

CREATE INDEX IF NOT EXISTS backup_runs_exported_idx
  ON public.backup_runs (exported_at DESC);

ALTER TABLE public.backup_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.backup_runs FROM anon;
REVOKE ALL ON public.backup_runs FROM authenticated;
GRANT ALL ON public.backup_runs TO service_role;

-- ============ system_maintenance (pengumuman / mode pemeliharaan) ============
CREATE TABLE IF NOT EXISTS public.system_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode text NOT NULL DEFAULT 'announcement'
    CHECK (mode IN ('announcement', 'maintenance')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
  message text NOT NULL CHECK (char_length(message) BETWEEN 3 AND 1000),
  -- Layanan terdampak, teks singkat dari admin global.
  services text NOT NULL DEFAULT '' CHECK (char_length(services) <= 300),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS system_maintenance_active_idx
  ON public.system_maintenance (is_active, starts_at DESC);

ALTER TABLE public.system_maintenance ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.system_maintenance FROM anon;
REVOKE ALL ON public.system_maintenance FROM authenticated;
GRANT ALL ON public.system_maintenance TO service_role;

-- Tanpa policy untuk anon/authenticated: hanya service role (server).
