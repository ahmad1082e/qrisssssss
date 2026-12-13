-- ============================================================
-- FALYZX GATEWAY — BOOTSTRAP INSTALASI BARU (database kosong)
-- Jalankan SEKALI di Supabase SQL Editor project BARU.
-- JANGAN jalankan di production yang sudah berjalan: gunakan
-- file supabase/migrations/*.sql berurutan untuk itu.
-- File ini = schema dasar yang sudah diperkeras (RLS server-only
-- untuk api_keys/notification_events/webhook_deliveries, merchants
-- baca kolom non-rahasia) + migration Batch B/C + audit hardening
-- 20261214000000 di bagian akhir, supaya instalasi baru setara.
-- ============================================================

-- 1. ROLES & ENUM
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'user');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;

DROP POLICY IF EXISTS "users read own roles" ON public.user_roles;
CREATE POLICY "users read own roles" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- 2. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles read own" ON public.profiles;
CREATE POLICY "profiles read own" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "profiles insert own" ON public.profiles;
CREATE POLICY "profiles insert own" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles update own" ON public.profiles;
CREATE POLICY "profiles update own" ON public.profiles
  FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. UPDATED_AT HELPER
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- 4. MERCHANTS
CREATE TABLE IF NOT EXISTS public.merchants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  store_name text NOT NULL DEFAULT 'Toko Saya',
  qris_static text,
  qris_merchant_name text,
  unique_code_enabled boolean NOT NULL DEFAULT true,
  qr_ttl_minutes integer NOT NULL DEFAULT 15,
  telegram_chat_id text,
  telegram_link_token text NOT NULL DEFAULT encode(extensions.gen_random_bytes(8), 'hex'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.merchants FROM anon;
GRANT SELECT (id, user_id, store_name, created_at, updated_at)
  ON public.merchants TO authenticated;
GRANT ALL ON public.merchants TO service_role;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "merchants read own" ON public.merchants;
CREATE POLICY "merchants read own" ON public.merchants
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

-- Tulis merchants hanya lewat server (service role).
DROP POLICY IF EXISTS "merchants insert own" ON public.merchants;
DROP POLICY IF EXISTS "merchants update own" ON public.merchants;

DROP TRIGGER IF EXISTS merchants_updated_at ON public.merchants;
CREATE TRIGGER merchants_updated_at BEFORE UPDATE ON public.merchants
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5. API KEYS
CREATE TABLE IF NOT EXISTS public.api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Default',
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  webhook_url text,
  webhook_secret text NOT NULL DEFAULT encode(extensions.gen_random_bytes(24), 'hex'),
  is_active boolean NOT NULL DEFAULT true,
  environment text,
  scopes jsonb,
  expires_at timestamptz,
  device_id text,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.api_keys FROM anon, authenticated;
GRANT ALL ON public.api_keys TO service_role;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "api keys own" ON public.api_keys;
CREATE POLICY "api keys own" ON public.api_keys
  FOR SELECT TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "api keys insert own" ON public.api_keys;
CREATE POLICY "api keys insert own" ON public.api_keys
  FOR INSERT TO authenticated
  WITH CHECK (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "api keys update own" ON public.api_keys;
CREATE POLICY "api keys update own" ON public.api_keys
  FOR UPDATE TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()))
  WITH CHECK (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "api keys delete own" ON public.api_keys;
CREATE POLICY "api keys delete own" ON public.api_keys
  FOR DELETE TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

DROP TRIGGER IF EXISTS api_keys_updated_at ON public.api_keys;
CREATE TRIGGER api_keys_updated_at BEFORE UPDATE ON public.api_keys
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 6. INVOICES
CREATE TABLE IF NOT EXISTS public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  invoice_ref text NOT NULL UNIQUE,
  external_id text,
  description text,
  customer_name text,
  amount_base integer NOT NULL,
  unique_code integer NOT NULL DEFAULT 0,
  amount_final integer NOT NULL,
  qr_payload text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING',
  paid_at timestamptz,
  paid_via text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invoices_status_check CHECK (status IN ('PENDING','PAID','EXPIRED','FAILED')),
  CONSTRAINT invoices_amount_check CHECK (amount_base > 0 AND amount_final > 0)
);

CREATE INDEX IF NOT EXISTS invoices_merchant_status_idx ON public.invoices (merchant_id, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_pending_amount_idx ON public.invoices (merchant_id, amount_final)
  WHERE status = 'PENDING';

GRANT SELECT ON public.invoices TO authenticated;
REVOKE SELECT ON public.invoices FROM anon;
GRANT ALL ON public.invoices TO service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invoices read own" ON public.invoices;
CREATE POLICY "invoices read own" ON public.invoices
  FOR SELECT TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

-- Drop permissive anonymous policy: checkout fetches scoped invoice data via server functions
DROP POLICY IF EXISTS "invoices anon read by ref" ON public.invoices;

-- Enable Supabase Realtime for authenticated merchant dashboards
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.invoices;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Drop client UPDATE policy: invoice state transitions (PAID/EXPIRED/CANCELLED) are enforced server-side only
DROP POLICY IF EXISTS "invoices update own" ON public.invoices;
REVOKE UPDATE ON public.invoices FROM authenticated;

DROP TRIGGER IF EXISTS invoices_updated_at ON public.invoices;
CREATE TRIGGER invoices_updated_at BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 7. NOTIFICATION EVENTS
CREATE TABLE IF NOT EXISTS public.notification_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  source text,
  raw_text text NOT NULL,
  parsed_amount integer,
  matched_invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  match_result text NOT NULL DEFAULT 'UNMATCHED',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notification_events_merchant_idx ON public.notification_events (merchant_id, created_at DESC);

REVOKE ALL ON public.notification_events FROM anon, authenticated;
GRANT ALL ON public.notification_events TO service_role;
ALTER TABLE public.notification_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification events read own" ON public.notification_events;
CREATE POLICY "notification events read own" ON public.notification_events
  FOR SELECT TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

-- 8. WEBHOOK DELIVERIES
CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE CASCADE,
  target_url text NOT NULL,
  attempt integer NOT NULL DEFAULT 1,
  response_status integer,
  response_body text,
  succeeded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_deliveries_merchant_idx ON public.webhook_deliveries (merchant_id, created_at DESC);

REVOKE ALL ON public.webhook_deliveries FROM anon, authenticated;
GRANT ALL ON public.webhook_deliveries TO service_role;
ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "webhook deliveries read own" ON public.webhook_deliveries;
CREATE POLICY "webhook deliveries read own" ON public.webhook_deliveries
  FOR SELECT TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

-- 9. EXPIRY FUNCTION
CREATE OR REPLACE FUNCTION public.expire_stale_invoices()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  UPDATE public.invoices
     SET status = 'EXPIRED'
   WHERE status = 'PENDING'
     AND expires_at < now();
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_stale_invoices() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_stale_invoices() TO service_role;

-- 10. CUSTOM CHECKOUT BRANDING STORAGE & POLICIES
-- Bucket khusus penyimpanan aset branding merchant (logo toko, ikon kustom, konfigurasi checkout)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'merchant-branding',
  'merchant-branding',
  true,
  2097152, -- 2MB max
  ARRAY['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp', 'application/json']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 2097152,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp', 'application/json'];

-- Kebijakan akses public read untuk aset branding checkout
DROP POLICY IF EXISTS "Public can view merchant branding" ON storage.objects;
CREATE POLICY "Public can view merchant branding" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'merchant-branding');

-- Unggah logo hanya lewat server (sanitasi SVG/ukuran); tidak ada
-- policy insert/update/delete langsung untuk authenticated.
DROP POLICY IF EXISTS "Merchants can upload own branding assets" ON storage.objects;
DROP POLICY IF EXISTS "Merchants can update own branding assets" ON storage.objects;
DROP POLICY IF EXISTS "Merchants can delete own branding assets" ON storage.objects;

-- 11. WEBHOOK OUTBOX (antrean webhook keluar persisten, lihat migration
-- 20261213000000_webhook_outbox.sql)
CREATE TABLE IF NOT EXISTS public.webhook_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  dedupe_key text NOT NULL UNIQUE,
  event text NOT NULL,
  target_url text NOT NULL,
  payload text NOT NULL,
  signature_timestamp text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PROCESSING', 'DELIVERED', 'FAILED', 'DEAD')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  last_response_status integer,
  locked_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS webhook_outbox_due_idx
  ON public.webhook_outbox (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS webhook_outbox_merchant_idx
  ON public.webhook_outbox (merchant_id, created_at DESC);

REVOKE ALL ON public.webhook_outbox FROM anon;
REVOKE ALL ON public.webhook_outbox FROM authenticated;
GRANT ALL ON public.webhook_outbox TO service_role;
ALTER TABLE public.webhook_outbox ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS webhook_outbox_updated_at ON public.webhook_outbox;
CREATE TRIGGER webhook_outbox_updated_at BEFORE UPDATE ON public.webhook_outbox
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 12. RIWAYAT STATUS TAGIHAN (lihat migration 20261213010000_invoice_status_history.sql)
CREATE TABLE IF NOT EXISTS public.invoice_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invoice_status_history_invoice_idx
  ON public.invoice_status_history (invoice_id, created_at ASC);

GRANT SELECT ON public.invoice_status_history TO authenticated;
REVOKE SELECT ON public.invoice_status_history FROM anon;
GRANT ALL ON public.invoice_status_history TO service_role;
ALTER TABLE public.invoice_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invoice status history read own" ON public.invoice_status_history;
CREATE POLICY "invoice status history read own" ON public.invoice_status_history
  FOR SELECT TO authenticated
  USING (merchant_id IN (SELECT id FROM public.merchants WHERE user_id = auth.uid()));

CREATE OR REPLACE FUNCTION public.record_invoice_status_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.invoice_status_history (merchant_id, invoice_id, from_status, to_status, note)
    VALUES (NEW.merchant_id, NEW.id, NULL, NEW.status, 'Tagihan dibuat');
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.invoice_status_history (merchant_id, invoice_id, from_status, to_status, note)
    VALUES (
      NEW.merchant_id,
      NEW.id,
      OLD.status,
      NEW.status,
      CASE
        WHEN NEW.status = 'PAID' AND NEW.paid_via IS NOT NULL THEN 'Lunas via ' || NEW.paid_via
        WHEN NEW.paid_via = 'CANCELLED' THEN 'Dibatalkan'
        ELSE NULL
      END
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS invoices_status_history ON public.invoices;
CREATE TRIGGER invoices_status_history
  AFTER INSERT OR UPDATE OF status ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.record_invoice_status_history();

-- Indeks pendukung agregasi pemasukan (paid_at) dan daftar transaksi.
CREATE INDEX IF NOT EXISTS invoices_merchant_paid_idx
  ON public.invoices (merchant_id, paid_at DESC) WHERE status = 'PAID';
CREATE INDEX IF NOT EXISTS invoices_merchant_created_idx
  ON public.invoices (merchant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notification_events_matched_idx
  ON public.notification_events (matched_invoice_id, created_at DESC);

-- ============================================================
-- 13. MIGRATION BATCH B/C + AUDIT HARDENING (salinan persis file
-- supabase/migrations/*, supaya bootstrap setara instalasi
-- berurutan. Pending-amount unique + outbox + status history
-- sudah ada di bagian 6/11/12 di atas.
-- ============================================================

-- ---- supabase/migrations/20261213020000_analytics_aggregation.sql ----
-- Agregasi analitik di SQL + indeks pencarian/paid_at.
--
-- Sampai migration ini dijalankan manual di Supabase SQL Editor, kode web
-- memakai jalur lama (hitung di memori dari baris terbatas) dan menampilkan
-- penanda jujur di UI bila data terpotong batas itu. Setelah migration ini
-- jalan, angka analitik dihitung penuh di database lewat RPC di bawah.
--
-- Keamanan RPC: SECURITY DEFINER dengan search_path terkunci. Pemanggil
-- terautentikasi hanya boleh membaca merchant miliknya sendiri (divalidasi
-- di dalam fungsi terhadap auth.uid()). service_role (server web, yang
-- sudah memverifikasi merchant dari sesi pengguna) boleh memanggil untuk
-- merchant yang diteruskan. anon tidak diberi hak eksekusi.
-- Sandbox ([SANDBOX]/SANDBOX-) tidak ikut terhitung, sama seperti kode web.
-- Semua pengelompokan hari/bulan memakai zona Asia/Jakarta (WIB).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Indeks agregasi & daftar (sebagian mungkin sudah ada dari migration
-- 20261213010000; IF NOT EXISTS membuat file ini aman dijalankan sendiri).
CREATE INDEX IF NOT EXISTS invoices_merchant_paid_idx
  ON public.invoices (merchant_id, paid_at DESC) WHERE status = 'PAID';
CREATE INDEX IF NOT EXISTS invoices_merchant_created_idx
  ON public.invoices (merchant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS invoices_merchant_status_created_idx
  ON public.invoices (merchant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS invoices_merchant_paid_via_idx
  ON public.invoices (merchant_id, paid_via) WHERE status = 'PAID';

-- Indeks pencarian teks (ilike) transaksi & log notifikasi.
CREATE INDEX IF NOT EXISTS invoices_invoice_ref_trgm_idx
  ON public.invoices USING gin (invoice_ref gin_trgm_ops);
CREATE INDEX IF NOT EXISTS invoices_customer_name_trgm_idx
  ON public.invoices USING gin (customer_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS invoices_external_id_trgm_idx
  ON public.invoices USING gin (external_id gin_trgm_ops);
CREATE INDEX IF NOT EXISTS notification_events_merchant_created_idx
  ON public.notification_events (merchant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notification_events_merchant_result_idx
  ON public.notification_events (merchant_id, match_result, created_at DESC);
CREATE INDEX IF NOT EXISTS notification_events_merchant_source_idx
  ON public.notification_events (merchant_id, source, created_at DESC);
CREATE INDEX IF NOT EXISTS notification_events_raw_text_trgm_idx
  ON public.notification_events USING gin (raw_text gin_trgm_ops);

-- Validasi kepemilikan bersama untuk RPC analitik.
CREATE OR REPLACE FUNCTION public.falyzx_assert_merchant_access(p_merchant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_merchant_id IS NULL THEN
    RAISE EXCEPTION 'merchant_id wajib diisi';
  END IF;
  -- auth.uid() null berarti service_role dari server web (anon tidak
  -- punya hak eksekusi fungsi ini). Pengguna terautentikasi hanya boleh
  -- merchant miliknya sendiri.
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.merchants
    WHERE id = p_merchant_id AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'merchant bukan milik pemanggil';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.falyzx_assert_merchant_access(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.falyzx_assert_merchant_access(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.falyzx_assert_merchant_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.falyzx_assert_merchant_access(uuid) TO service_role;

-- Ringkasan analitik satu periode + periode pembanding sejajar.
-- Pendapatan/lunas dihitung dari paid_at (cadangan created_at bila
-- paid_at kosong, sama seperti kode web); total/status dari created_at.
CREATE OR REPLACE FUNCTION public.falyzx_analytics_summary(
  p_merchant_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_prev_start timestamptz,
  p_prev_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM public.falyzx_assert_merchant_access(p_merchant_id);
  IF p_start IS NULL OR p_end IS NULL OR p_start >= p_end
     OR p_prev_start IS NULL OR p_prev_end IS NULL OR p_prev_start >= p_prev_end THEN
    RAISE EXCEPTION 'rentang periode tidak valid';
  END IF;
  IF p_end - p_start > interval '5 years' THEN
    RAISE EXCEPTION 'rentang periode terlalu panjang';
  END IF;

  WITH live AS (
    SELECT *
    FROM public.invoices
    WHERE merchant_id = p_merchant_id
      AND COALESCE(description, '') NOT ILIKE '%[SANDBOX]%'
      AND COALESCE(external_id, '') NOT ILIKE 'SANDBOX-%'
  ),
  cur_created AS (
    SELECT * FROM live WHERE created_at >= p_start AND created_at < p_end
  ),
  prev_created AS (
    SELECT * FROM live WHERE created_at >= p_prev_start AND created_at < p_prev_end
  ),
  cur_paid AS (
    SELECT * FROM live
    WHERE status = 'PAID'
      AND COALESCE(paid_at, created_at) >= p_start
      AND COALESCE(paid_at, created_at) < p_end
  ),
  prev_paid AS (
    SELECT * FROM live
    WHERE status = 'PAID'
      AND COALESCE(paid_at, created_at) >= p_prev_start
      AND COALESCE(paid_at, created_at) < p_prev_end
  )
  SELECT jsonb_build_object(
    'current', jsonb_build_object(
      'revenue', COALESCE((SELECT SUM(amount_final) FROM cur_paid), 0),
      'paid_count', (SELECT COUNT(*) FROM cur_paid),
      'total_transactions', (SELECT COUNT(*) FROM cur_created),
      'pending_count', (SELECT COUNT(*) FROM cur_created WHERE status = 'PENDING'),
      'expired_count', (SELECT COUNT(*) FROM cur_created
                        WHERE status = 'EXPIRED' AND COALESCE(paid_via, '') <> 'CANCELLED'),
      'failed_count', (SELECT COUNT(*) FROM cur_created
                       WHERE status = 'FAILED' OR paid_via = 'CANCELLED'),
      'cancelled_count', (SELECT COUNT(*) FROM cur_created WHERE paid_via = 'CANCELLED'),
      'pending_exposure', COALESCE((SELECT SUM(amount_final) FROM cur_created
                                    WHERE status = 'PENDING'), 0),
      'highest_transaction', COALESCE((SELECT MAX(amount_final) FROM cur_paid), 0),
      'average_settlement_seconds', (
        SELECT CASE WHEN COUNT(*) = 0 THEN NULL
                    ELSE ROUND(AVG(EXTRACT(EPOCH FROM (paid_at - created_at))))::bigint END
        FROM cur_paid WHERE paid_at IS NOT NULL
      )
    ),
    'previous', jsonb_build_object(
      'revenue', COALESCE((SELECT SUM(amount_final) FROM prev_paid), 0),
      'paid_count', (SELECT COUNT(*) FROM prev_paid),
      'total_transactions', (SELECT COUNT(*) FROM prev_created)
    ),
    'status_distribution', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('status', s.status, 'count', s.cnt)
                       ORDER BY s.cnt DESC)
      FROM (
        SELECT CASE WHEN paid_via = 'CANCELLED' THEN 'CANCELLED' ELSE status END AS status,
               COUNT(*) AS cnt
        FROM cur_created GROUP BY 1
      ) s
    ), '[]'::jsonb),
    'top_channels', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('channel', c.channel, 'count', c.cnt,
                                          'revenue', c.rev) ORDER BY c.cnt DESC)
      FROM (
        SELECT COALESCE(NULLIF(TRIM(paid_via), ''), 'QRIS Dinamis') AS channel,
               COUNT(*) AS cnt, SUM(amount_final) AS rev
        FROM cur_paid GROUP BY 1 ORDER BY cnt DESC LIMIT 10
      ) c
    ), '[]'::jsonb),
    'hourly', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('hour', h.hour, 'count', h.cnt,
                                          'volume', h.vol) ORDER BY h.hour)
      FROM (
        SELECT EXTRACT(HOUR FROM (COALESCE(paid_at, created_at)
                                  AT TIME ZONE 'Asia/Jakarta'))::int AS hour,
               COUNT(*) AS cnt, SUM(amount_final) AS vol
        FROM cur_paid GROUP BY 1
      ) h
    ), '[]'::jsonb),
    'daily', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('date', d.day, 'count', d.cnt,
                                          'volume', d.vol) ORDER BY d.day)
      FROM (
        SELECT (COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta')::date AS day,
               COUNT(*) AS cnt, SUM(amount_final) AS vol
        FROM cur_paid GROUP BY 1
      ) d
    ), '[]'::jsonb),
    'daily_previous', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('date', d.day, 'count', d.cnt,
                                          'volume', d.vol) ORDER BY d.day)
      FROM (
        SELECT (COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta')::date AS day,
               COUNT(*) AS cnt, SUM(amount_final) AS vol
        FROM prev_paid GROUP BY 1
      ) d
    ), '[]'::jsonb),
    'monthly', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('month', m.month, 'count', m.cnt,
                                          'volume', m.vol) ORDER BY m.month)
      FROM (
        SELECT to_char(date_trunc('month',
                 COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta'),
                 'YYYY-MM') AS month,
               COUNT(*) AS cnt, SUM(amount_final) AS vol
        FROM live
        WHERE status = 'PAID'
          AND COALESCE(paid_at, created_at) >=
              ((date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')
                - interval '5 months') AT TIME ZONE 'Asia/Jakarta')
        GROUP BY 1
      ) m
    ), '[]'::jsonb),
    'weekly', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('week_start', w.week_start,
                                          'count', w.cnt, 'volume', w.vol)
                       ORDER BY w.week_start)
      FROM (
        SELECT ((COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta')::date
                - ((EXTRACT(ISODOW FROM
                      (COALESCE(paid_at, created_at) AT TIME ZONE 'Asia/Jakarta'))::int) - 1)
               ) AS week_start,
               COUNT(*) AS cnt, SUM(amount_final) AS vol
        FROM live
        WHERE status = 'PAID'
          AND COALESCE(paid_at, created_at) >=
              (((now() AT TIME ZONE 'Asia/Jakarta')::date - 55)
               ::timestamp AT TIME ZONE 'Asia/Jakarta')
        GROUP BY 1
      ) w
    ), '[]'::jsonb),
    'notification_sources', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('source', n.source, 'count', n.cnt,
                                          'matched', n.matched) ORDER BY n.cnt DESC)
      FROM (
        SELECT COALESCE(NULLIF(TRIM(source), ''), 'Tidak tercatat') AS source,
               COUNT(*) AS cnt,
               COUNT(*) FILTER (WHERE match_result = 'MATCHED') AS matched
        FROM public.notification_events
        WHERE merchant_id = p_merchant_id
          AND created_at >= p_start AND created_at < p_end
          AND COALESCE(source, '') NOT ILIKE '%TEST%'
        GROUP BY 1 ORDER BY cnt DESC LIMIT 10
      ) n
    ), '[]'::jsonb),
    'ticket_sizes', jsonb_build_object(
      'micro', (SELECT COUNT(*) FROM cur_paid WHERE amount_final < 50000),
      'medium', (SELECT COUNT(*) FROM cur_paid
                 WHERE amount_final >= 50000 AND amount_final <= 500000),
      'large', (SELECT COUNT(*) FROM cur_paid WHERE amount_final > 500000)
    )
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.falyzx_analytics_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.falyzx_analytics_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.falyzx_analytics_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.falyzx_analytics_summary(uuid, timestamptz, timestamptz, timestamptz, timestamptz) TO service_role;

-- Statistik workspace (hari ini WIB diteruskan pemanggil) tanpa memuat
-- seluruh tagihan ke memori server.
CREATE OR REPLACE FUNCTION public.falyzx_workspace_stats(
  p_merchant_id uuid,
  p_today_start timestamptz,
  p_today_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM public.falyzx_assert_merchant_access(p_merchant_id);
  IF p_today_start IS NULL OR p_today_end IS NULL OR p_today_start >= p_today_end THEN
    RAISE EXCEPTION 'rentang hari ini tidak valid';
  END IF;

  WITH live AS (
    SELECT *
    FROM public.invoices
    WHERE merchant_id = p_merchant_id
      AND COALESCE(description, '') NOT ILIKE '%[SANDBOX]%'
      AND COALESCE(external_id, '') NOT ILIKE 'SANDBOX-%'
  )
  SELECT jsonb_build_object(
    'paid_today', (SELECT COUNT(*) FROM live
                   WHERE status = 'PAID' AND paid_at >= p_today_start
                     AND paid_at < p_today_end),
    'amount_today', COALESCE((SELECT SUM(amount_final) FROM live
                              WHERE status = 'PAID' AND paid_at >= p_today_start
                                AND paid_at < p_today_end), 0),
    'pending_count', (SELECT COUNT(*) FROM live WHERE status = 'PENDING'),
    'total_invoices', (SELECT COUNT(*) FROM live),
    'total_paid_count', (SELECT COUNT(*) FROM live WHERE status = 'PAID'),
    'total_paid_amount', COALESCE((SELECT SUM(amount_final) FROM live
                                   WHERE status = 'PAID'), 0)
  ) INTO result;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.falyzx_workspace_stats(uuid, timestamptz, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.falyzx_workspace_stats(uuid, timestamptz, timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.falyzx_workspace_stats(uuid, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.falyzx_workspace_stats(uuid, timestamptz, timestamptz) TO service_role;

-- ---- supabase/migrations/20261213030000_developer_security.sql ----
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

-- ---- supabase/migrations/20261213040000_devices.sql ----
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

-- ---- supabase/migrations/20261213050000_report_downloads.sql ----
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

-- ---- supabase/migrations/20261213060000_merchant_members.sql ----
-- Batch B: Tim (merchant_members + undangan).
-- Aman dijalankan ulang (idempotent). Kode aplikasi degrade gracefully
-- bila migration ini belum dijalankan: hanya pemilik toko yang bisa
-- mengakses dashboard, seperti sebelum fitur tim ada.
--
-- Keamanan: tabel server-only. authenticated dan anon tidak diberi akses;
-- semua baca/tulis lewat server function service role dengan permission
-- server-side. Token undangan hanya disimpan sebagai hash SHA-256;
-- token aslinya ditampilkan sekali ke pengundang dan tidak pernah
-- tersimpan di database.

CREATE TABLE IF NOT EXISTS public.merchant_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  -- Terisi setelah undangan diterima; kosong selama masih undangan.
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  invite_email text NOT NULL CHECK (char_length(invite_email) <= 254),
  role text NOT NULL CHECK (role IN ('admin', 'developer', 'finance', 'viewer')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'revoked')),
  invite_token_hash text CHECK (invite_token_hash IS NULL OR char_length(invite_token_hash) = 64),
  invite_expires_at timestamptz,
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Satu undangan/keanggotaan hidup per email per merchant.
CREATE UNIQUE INDEX IF NOT EXISTS merchant_members_merchant_email_live_idx
  ON public.merchant_members (merchant_id, lower(invite_email))
  WHERE status IN ('invited', 'active');

-- Satu keanggotaan aktif per pengguna per merchant.
CREATE UNIQUE INDEX IF NOT EXISTS merchant_members_merchant_user_active_idx
  ON public.merchant_members (merchant_id, user_id)
  WHERE status = 'active' AND user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS merchant_members_user_status_idx
  ON public.merchant_members (user_id, status);
CREATE INDEX IF NOT EXISTS merchant_members_merchant_status_idx
  ON public.merchant_members (merchant_id, status);
CREATE INDEX IF NOT EXISTS merchant_members_token_hash_idx
  ON public.merchant_members (invite_token_hash)
  WHERE invite_token_hash IS NOT NULL;

ALTER TABLE public.merchant_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merchant_members FROM anon;
REVOKE ALL ON public.merchant_members FROM authenticated;
GRANT ALL ON public.merchant_members TO service_role;

-- Tidak ada policy untuk anon/authenticated: tanpa grant, PostgREST
-- dan realtime klien tidak bisa membaca atau menulis tabel ini.

-- ---- supabase/migrations/20261213070000_merchant_subscriptions.sql ----
-- Batch B: Paket langganan (merchant_subscriptions + subscription_history).
-- Aman dijalankan ulang (idempotent). Kode aplikasi degrade gracefully
-- bila migration ini belum dijalankan: paket tampil Free bawaan, batas
-- perangkat tetap berlaku untuk penambahan baru, kuota API dihitung
-- tetapi belum ditegakkan, dan halaman Paket menjelaskan migration ini.
--
-- Pembayaran paket tahap ini manual (dicatat pemilik/admin dengan
-- catatan), tidak ada pembayaran otomatis palsu. Riwayat mencatat
-- siapa mengubah, kapan, dari paket apa ke paket apa.
--
-- Keamanan: kedua tabel server-only (service role saja).

CREATE TABLE IF NOT EXISTS public.merchant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL UNIQUE REFERENCES public.merchants(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'business')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  -- Catatan pembayaran manual terakhir (mis. "transfer 13 Des"), bukan data kartu.
  payment_note text CHECK (payment_note IS NULL OR char_length(payment_note) <= 300),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subscription_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  from_plan text CHECK (from_plan IS NULL OR from_plan IN ('free', 'pro', 'business')),
  to_plan text NOT NULL CHECK (to_plan IN ('free', 'pro', 'business')),
  months integer CHECK (months IS NULL OR months IN (1, 3, 6, 12)),
  period_start timestamptz,
  period_end timestamptz,
  note text CHECK (note IS NULL OR char_length(note) <= 300),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_email text CHECK (changed_by_email IS NULL OR char_length(changed_by_email) <= 254),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS subscription_history_merchant_created_idx
  ON public.subscription_history (merchant_id, created_at DESC);

ALTER TABLE public.merchant_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.merchant_subscriptions FROM anon;
REVOKE ALL ON public.merchant_subscriptions FROM authenticated;
GRANT ALL ON public.merchant_subscriptions TO service_role;

ALTER TABLE public.subscription_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_history FROM anon;
REVOKE ALL ON public.subscription_history FROM authenticated;
GRANT ALL ON public.subscription_history TO service_role;

-- ---- supabase/migrations/20261213080000_support_center.sql ----
-- Batch B: Pusat Bantuan (support_tickets + support_messages + bucket lampiran).
-- Aman dijalankan ulang (idempotent). Kode aplikasi degrade gracefully
-- bila migration ini belum dijalankan: halaman Bantuan menjelaskan
-- migration yang dibutuhkan, tidak crash, dan tidak menampilkan tiket palsu.
--
-- Keamanan: tabel server-only (service role saja). Balasan admin hanya
-- dari pengguna ber-role global admin (public.user_roles), diperiksa
-- server-side. Lampiran di bucket privat support-attachments: tidak ada
-- akses publik; unduhan lewat signed URL berumur pendek yang dibuat
-- server setelah memeriksa pemilik tiket / admin. Validasi tipe dan
-- ukuran lampiran dilakukan server-side sebelum unggah.

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_by_email text CHECK (created_by_email IS NULL OR char_length(created_by_email) <= 254),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 160),
  category text NOT NULL DEFAULT 'lainnya'
    CHECK (category IN ('pembayaran', 'perangkat', 'api', 'akun', 'lainnya')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'waiting_user', 'resolved', 'closed')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  author_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_email text CHECK (author_email IS NULL OR char_length(author_email) <= 254),
  -- true hanya untuk balasan admin global FALYZX.
  is_admin boolean NOT NULL DEFAULT false,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000),
  -- Path objek di bucket support-attachments (bukan URL publik).
  attachment_path text CHECK (attachment_path IS NULL OR char_length(attachment_path) <= 300),
  attachment_name text CHECK (attachment_name IS NULL OR char_length(attachment_name) <= 120),
  attachment_type text CHECK (attachment_type IS NULL OR char_length(attachment_type) <= 80),
  attachment_size integer CHECK (attachment_size IS NULL OR attachment_size >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_tickets_merchant_updated_idx
  ON public.support_tickets (merchant_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_status_updated_idx
  ON public.support_tickets (status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS support_messages_ticket_created_idx
  ON public.support_messages (ticket_id, created_at ASC);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_tickets FROM anon;
REVOKE ALL ON public.support_tickets FROM authenticated;
GRANT ALL ON public.support_tickets TO service_role;

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_messages FROM anon;
REVOKE ALL ON public.support_messages FROM authenticated;
GRANT ALL ON public.support_messages TO service_role;

-- Bucket lampiran privat. Batas ukuran dan tipe juga ditegakkan di
-- server sebelum unggah; batas di bucket adalah lapis kedua.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'support-attachments',
  'support-attachments',
  false,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain']
)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 2097152,
      allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain'];

-- Tanpa policy storage untuk anon/authenticated: hanya service role
-- (server) yang bisa unggah dan membuat signed URL.

-- ---- supabase/migrations/20261213090000_ops_batch_c.sql ----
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

-- ---- supabase/migrations/20261213100000_joy_analyses.sql ----
-- Joy Intelligence AI: riwayat hasil analisis per merchant.
-- Aman dijalankan ulang. Kode degrade gracefully bila belum dijalankan:
-- hasil analisis tetap dikembalikan, hanya tidak tercatat.
-- Tabel server-only; result_text adalah jawaban AI dari agregat anonim,
-- tidak memuat data pribadi pembeli.

CREATE TABLE IF NOT EXISTS public.joy_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (char_length(mode) <= 40),
  model text NOT NULL CHECK (char_length(model) <= 80),
  result_text text NOT NULL CHECK (char_length(result_text) <= 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS joy_analyses_merchant_created_idx
  ON public.joy_analyses (merchant_id, created_at DESC);

ALTER TABLE public.joy_analyses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.joy_analyses FROM anon;
REVOKE ALL ON public.joy_analyses FROM authenticated;
GRANT ALL ON public.joy_analyses TO service_role;

-- ---- supabase/migrations/20261214000000_audit_hardening.sql ----
-- Audit hardening 2026-12-14: scope/environment API key, environment
-- invoice dari server, persistensi Telegram/insiden/kuota Joy, dan
-- pengajuan paket. Idempoten; kode aplikasi degrade gracefully selama
-- migration ini belum dijalankan (scope diturunkan dari key_prefix/label
-- yang disimpan server, marker sandbox dibersihkan dari input live).
--
-- CATATAN backfill invoice: baris lama ditandai sandbox dari marker teks
-- yang dulu ditulis server. Invoice live lama yang terlanjur memakai
-- marker "[SANDBOX]"/external_id "SANDBOX..." sebelum perbaikan akan
-- ikut terbaca sandbox; periksa manual bila ada:
--   select invoice_ref, description, external_id from public.invoices
--   where environment = 'sandbox' order by created_at desc;

-- 1. API key: environment, scopes, expiry, binding perangkat.
alter table public.api_keys add column if not exists environment text;
alter table public.api_keys add column if not exists scopes jsonb;
alter table public.api_keys add column if not exists expires_at timestamptz;
alter table public.api_keys add column if not exists device_id text;

update public.api_keys
set environment = case
  when key_prefix like 'csk_test_%' then 'sandbox'
  else 'live'
end
where environment is null;

update public.api_keys
set scopes = case
  when environment = 'sandbox'
    then '["invoices:create","invoices:read","invoices:cancel","balance:read"]'::jsonb
  when label like 'Android:%'
    then '["ingest:write","device:heartbeat"]'::jsonb
  else '["invoices:create","invoices:read","invoices:cancel","balance:read","ingest:write","device:heartbeat"]'::jsonb
end
where scopes is null;

alter table public.api_keys
  drop constraint if exists api_keys_environment_check;
alter table public.api_keys
  add constraint api_keys_environment_check
  check (environment is null or environment in ('live', 'sandbox'));

create index if not exists api_keys_merchant_active_idx
  on public.api_keys (merchant_id, is_active, created_at desc);

-- 2. Invoice: environment ditentukan server dari key/jalur pembuatan.
alter table public.invoices add column if not exists environment text;

update public.invoices
set environment = case
  when description like '%[SANDBOX]%' or external_id ilike 'SANDBOX%'
    then 'sandbox'
  else 'live'
end
where environment is null;

alter table public.invoices
  drop constraint if exists invoices_environment_check;
alter table public.invoices
  add constraint invoices_environment_check
  check (environment is null or environment in ('live', 'sandbox'));

create index if not exists invoices_merchant_env_status_idx
  on public.invoices (merchant_id, environment, status, created_at desc);

-- 3. Preferensi + custom bot token Telegram per merchant (persisten).
-- custom_bot_token_encrypted: AES-256-GCM oleh aplikasi bila
-- TELEGRAM_TOKEN_ENCRYPTION_KEY/SESSION_SECRET tersedia; format
-- "enc:v1:<iv>:<tag>:<ciphertext>" base64. Tanpa kunci enkripsi,
-- aplikasi menolak menyimpan custom token (tidak plaintext).
create table if not exists public.merchant_telegram_settings (
  merchant_id uuid primary key references public.merchants(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb,
  custom_bot_token_encrypted text,
  updated_at timestamptz not null default now()
);
alter table public.merchant_telegram_settings enable row level security;
revoke all on public.merchant_telegram_settings from anon, authenticated;
grant all on public.merchant_telegram_settings to service_role;

-- 4. Insiden & maintenance terjadwal halaman status (satu sumber:
-- tabel ini + system_maintenance untuk banner; store in-memory lama
-- dihapus dari kode).
create table if not exists public.system_incidents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('incident', 'maintenance')),
  title text not null,
  service_id text not null,
  severity text,
  status text not null,
  description text,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  updates jsonb not null default '[]'::jsonb,
  resolved_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.system_incidents enable row level security;
revoke all on public.system_incidents from anon, authenticated;
grant all on public.system_incidents to service_role;
create index if not exists system_incidents_kind_created_idx
  on public.system_incidents (kind, created_at desc);

-- 5. Kuota harian Joy persisten (atomik lewat RPC).
create table if not exists public.joy_daily_usage (
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  usage_date date not null,
  used_count integer not null default 0,
  primary key (merchant_id, usage_date)
);
alter table public.joy_daily_usage enable row level security;
revoke all on public.joy_daily_usage from anon, authenticated;
grant all on public.joy_daily_usage to service_role;

create or replace function public.falyzx_joy_usage_hit(
  p_merchant_id uuid,
  p_limit integer
)
returns table (allowed boolean, used_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (now() at time zone 'Asia/Jakarta')::date;
  v_count integer;
begin
  insert into public.joy_daily_usage (merchant_id, usage_date, used_count)
  values (p_merchant_id, v_date, 0)
  on conflict (merchant_id, usage_date) do nothing;

  select used_count into v_count
  from public.joy_daily_usage
  where merchant_id = p_merchant_id and usage_date = v_date
  for update;

  if v_count >= p_limit then
    return query select false, v_count;
    return;
  end if;

  update public.joy_daily_usage
  set used_count = used_count + 1
  where merchant_id = p_merchant_id and usage_date = v_date
  returning used_count into v_count;

  return query select true, v_count;
end;
$$;
revoke all on function public.falyzx_joy_usage_hit(uuid, integer) from public, anon, authenticated;
grant execute on function public.falyzx_joy_usage_hit(uuid, integer) to service_role;

-- Refund kuota bila panggilan Gemini gagal.
create or replace function public.falyzx_joy_usage_refund(p_merchant_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.joy_daily_usage
  set used_count = greatest(used_count - 1, 0)
  where merchant_id = p_merchant_id
    and usage_date = (now() at time zone 'Asia/Jakarta')::date;
$$;
revoke all on function public.falyzx_joy_usage_refund(uuid) from public, anon, authenticated;
grant execute on function public.falyzx_joy_usage_refund(uuid) to service_role;

-- 6. Pengajuan naik paket oleh merchant (aktivasi hanya admin global /
-- pembayaran terverifikasi, bukan merchant sendiri).
create table if not exists public.subscription_requests (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  requested_plan text not null,
  months integer not null default 1,
  note text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  requested_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscription_requests enable row level security;
revoke all on public.subscription_requests from anon, authenticated;
grant all on public.subscription_requests to service_role;
create index if not exists subscription_requests_merchant_idx
  on public.subscription_requests (merchant_id, created_at desc);
