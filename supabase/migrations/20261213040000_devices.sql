-- Tahap 3 upgrade: tabel perangkat (device management + heartbeat APK).
-- Aman dijalankan ulang (idempotent). Kode aplikasi degrade gracefully
-- bila migration ini belum dijalankan: heartbeat tetap diterima seperti
-- jalur lama (tidak tercatat), ingest notifikasi tetap jalan, dan
-- halaman Perangkat menampilkan status "belum aktif".
--
-- Keamanan (pelajaran tahap 2): tabel ini server-only. authenticated
-- dan anon tidak diberi akses sama sekali; daftar perangkat dibaca
-- lewat server function service role dengan validasi kepemilikan
-- merchant, dan device_id hanya ditampilkan termasking sebagian.
-- Tulis hanya service role (heartbeat/ingest terautentikasi API key,
-- putuskan/sambungkan lagi lewat dashboard).
--
-- device_id adalah identifier stabil buatan APK (hash, bukan IMEI
-- atau identifier sensitif). Satu baris per (merchant_id, device_id)
-- supaya heartbeat berulang tidak membuat baris dobel (upsert).
-- revoked_at terisi = perangkat diputuskan dari dashboard; heartbeat
-- dan ingest berikutnya dari perangkat itu ditolak server. Perangkat
-- yang belum punya baris tidak terpengaruh (jalur lama tetap jalan).

CREATE TABLE IF NOT EXISTS public.devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  device_id text NOT NULL CHECK (char_length(device_id) BETWEEN 4 AND 100),
  device_name text CHECK (device_name IS NULL OR char_length(device_name) <= 80),
  apk_version text CHECK (apk_version IS NULL OR char_length(apk_version) <= 20),
  notification_permission boolean,
  monitored_app_count integer CHECK (
    monitored_app_count IS NULL OR monitored_app_count BETWEEN 0 AND 500
  ),
  pending_queue_count integer CHECK (
    pending_queue_count IS NULL OR pending_queue_count BETWEEN 0 AND 100000
  ),
  last_seen_at timestamptz,
  last_activity_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, device_id)
);

CREATE INDEX IF NOT EXISTS devices_merchant_last_seen_idx
  ON public.devices (merchant_id, last_seen_at DESC);

ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.devices FROM anon;
REVOKE ALL ON public.devices FROM authenticated;
GRANT ALL ON public.devices TO service_role;

-- Tidak ada policy untuk anon/authenticated: tanpa grant, PostgREST
-- dan realtime klien tidak bisa membaca tabel ini. Halaman Perangkat
-- memakai polling server function (bukan realtime) karena itu.
