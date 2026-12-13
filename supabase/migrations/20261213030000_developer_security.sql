-- Tahap 2 upgrade: audit log, rate limit persisten, perbaikan RLS.
-- Aman dijalankan ulang (idempotent). Kode aplikasi degrade gracefully
-- bila migration ini belum dijalankan: audit tidak tercatat dan rate
-- limit kembali ke in-memory.
--
-- Temuan RLS yang diperbaiki di sini (dari audit kode migration):
-- 1. api_keys: authenticated punya SELECT/INSERT/UPDATE/DELETE baris
--    sendiri, jadi key_hash dan webhook_secret bisa dibaca langsung
--    lewat PostgREST dan webhook bisa diubah tanpa lewat dashboard.
--    Klien web tidak pernah membaca tabel ini langsung (semua lewat
--    server function service role), jadi akses authenticated dicabut.
-- 2. merchants: authenticated bisa INSERT/UPDATE baris sendiri dan
--    membaca telegram_link_token. Tulis dicabut; baca dibatasi kolom
--    non-rahasia (policy realtime invoices butuh subquery id/user_id).
-- 3. notification_events: SELECT sendiri membuka raw_text notifikasi
--    mentah lewat PostgREST/realtime. Dashboard membaca versi tersamar
--    dari server, jadi SELECT authenticated dicabut. Dampak: invalidasi
--    realtime log notifikasi berhenti; polling dashboard tetap jalan.
-- 4. webhook_deliveries: SELECT sendiri tidak dipakai klien (server
--    function), dicabut agar response_body tidak terbuka langsung.
-- 5. invoices: pastikan UPDATE/INSERT/DELETE authenticated tetap
--    tertutup (pengulangan hardening 20261110); SELECT sendiri tetap
--    untuk realtime, dibatasi policy merchant sendiri.
-- Tabel lama products/orders/payment_events sudah di-DROP migration
-- 20260817035355; blok DO di bawah hanya berjaga bila masih ada.

-- ============ audit_logs ============
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  action text NOT NULL,
  target_type text,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_merchant_created_idx
  ON public.audit_logs (merchant_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_logs FROM anon;
REVOKE ALL ON public.audit_logs FROM authenticated;
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;

DROP POLICY IF EXISTS "audit logs read own" ON public.audit_logs;
CREATE POLICY "audit logs read own" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

-- ============ rate limit persisten ============
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  identifier text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  hit_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rate_limit_buckets FROM anon;
REVOKE ALL ON public.rate_limit_buckets FROM authenticated;
GRANT ALL ON public.rate_limit_buckets TO service_role;

-- Jendela tetap (fixed window) atomik: satu baris per identifier
-- (identifier sudah di-hash SHA-256 oleh aplikasi).
CREATE OR REPLACE FUNCTION public.falyzx_rate_limit_hit(
  p_identifier text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS TABLE (allowed boolean, remaining integer, reset_seconds integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  bucket public.rate_limit_buckets%ROWTYPE;
  window_end timestamptz;
BEGIN
  INSERT INTO public.rate_limit_buckets (identifier, window_start, hit_count, updated_at)
  VALUES (p_identifier, now(), 1, now())
  ON CONFLICT (identifier) DO UPDATE SET
    window_start = CASE
      WHEN public.rate_limit_buckets.window_start + make_interval(secs => p_window_seconds) <= now()
      THEN now()
      ELSE public.rate_limit_buckets.window_start
    END,
    hit_count = CASE
      WHEN public.rate_limit_buckets.window_start + make_interval(secs => p_window_seconds) <= now()
      THEN 1
      ELSE public.rate_limit_buckets.hit_count + 1
    END,
    updated_at = now()
  RETURNING * INTO bucket;

  window_end := bucket.window_start + make_interval(secs => p_window_seconds);
  allowed := bucket.hit_count <= p_limit;
  remaining := GREATEST(0, p_limit - bucket.hit_count);
  reset_seconds := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (window_end - now())))::integer);
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.falyzx_rate_limit_hit(text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.falyzx_rate_limit_hit(text, integer, integer) FROM anon;
REVOKE ALL ON FUNCTION public.falyzx_rate_limit_hit(text, integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.falyzx_rate_limit_hit(text, integer, integer) TO service_role;

-- ============ perbaikan RLS tabel lama ============
-- api_keys: server saja.
DROP POLICY IF EXISTS "api keys own" ON public.api_keys;
DROP POLICY IF EXISTS "api keys insert own" ON public.api_keys;
DROP POLICY IF EXISTS "api keys update own" ON public.api_keys;
DROP POLICY IF EXISTS "api keys delete own" ON public.api_keys;
REVOKE ALL ON public.api_keys FROM anon;
REVOKE ALL ON public.api_keys FROM authenticated;
GRANT ALL ON public.api_keys TO service_role;

-- merchants: baca kolom non-rahasia saja, tulis server saja.
DROP POLICY IF EXISTS "merchants insert own" ON public.merchants;
DROP POLICY IF EXISTS "merchants update own" ON public.merchants;
REVOKE ALL ON public.merchants FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.merchants FROM authenticated;
REVOKE SELECT ON public.merchants FROM authenticated;
GRANT SELECT (id, user_id, store_name, created_at, updated_at)
  ON public.merchants TO authenticated;
GRANT ALL ON public.merchants TO service_role;

-- invoices: baca sendiri (realtime), tulis server saja.
DROP POLICY IF EXISTS "invoices update own" ON public.invoices;
REVOKE ALL ON public.invoices FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.invoices FROM authenticated;
GRANT SELECT ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;

-- notification_events: raw_text hanya lewat server (tersamar).
DROP POLICY IF EXISTS "notification events read own" ON public.notification_events;
REVOKE ALL ON public.notification_events FROM anon;
REVOKE ALL ON public.notification_events FROM authenticated;
GRANT ALL ON public.notification_events TO service_role;

-- webhook_deliveries: lewat server saja.
DROP POLICY IF EXISTS "webhook deliveries read own" ON public.webhook_deliveries;
REVOKE ALL ON public.webhook_deliveries FROM anon;
REVOKE ALL ON public.webhook_deliveries FROM authenticated;
GRANT ALL ON public.webhook_deliveries TO service_role;

-- webhook_outbox: pastikan tetap server saja (migration 20261213000000).
DO $$
BEGIN
  IF to_regclass('public.webhook_outbox') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.webhook_outbox FROM anon';
    EXECUTE 'REVOKE ALL ON public.webhook_outbox FROM authenticated';
    EXECUTE 'GRANT ALL ON public.webhook_outbox TO service_role';
  END IF;
END $$;

-- Tabel era lama bila masih ada di database produksi.
DO $$
DECLARE
  legacy text;
BEGIN
  FOREACH legacy IN ARRAY ARRAY['products', 'orders', 'payment_events']
  LOOP
    IF to_regclass('public.' || legacy) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', legacy);
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', legacy);
      EXECUTE format('GRANT ALL ON public.%I TO service_role', legacy);
    END IF;
  END LOOP;
END $$;
