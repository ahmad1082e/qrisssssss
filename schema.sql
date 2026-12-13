-- ============================================================
-- FALYZX GATEWAY SCHEMA MIGRATION SCRIPT
-- Jalankan script SQL ini di Supabase SQL Editor:
-- https://supabase.com/dashboard/project/pnfrxqmvubpjcvleiibm/sql/new
-- ============================================================

-- 1. ROLES & ENUM
CREATE TYPE public.app_role AS ENUM ('admin', 'user');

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

GRANT SELECT, INSERT, UPDATE ON public.merchants TO authenticated;
GRANT ALL ON public.merchants TO service_role;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "merchants read own" ON public.merchants;
CREATE POLICY "merchants read own" ON public.merchants
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "merchants insert own" ON public.merchants;
CREATE POLICY "merchants insert own" ON public.merchants
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "merchants update own" ON public.merchants;
CREATE POLICY "merchants update own" ON public.merchants
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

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
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.api_keys TO authenticated;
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

GRANT SELECT ON public.notification_events TO authenticated;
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

GRANT SELECT ON public.webhook_deliveries TO authenticated;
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

-- Kebijakan unggah logo merchant (dibatasi ketat ke prefix ID merchant milik user login)
DROP POLICY IF EXISTS "Merchants can upload own branding assets" ON storage.objects;
CREATE POLICY "Merchants can upload own branding assets" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'merchant-branding'
    AND name LIKE ('logos/' || COALESCE((SELECT id::text FROM public.merchants WHERE user_id = auth.uid() LIMIT 1), '___none___') || '-%')
  );

-- Kebijakan modifikasi logo merchant
DROP POLICY IF EXISTS "Merchants can update own branding assets" ON storage.objects;
CREATE POLICY "Merchants can update own branding assets" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'merchant-branding'
    AND name LIKE ('logos/' || COALESCE((SELECT id::text FROM public.merchants WHERE user_id = auth.uid() LIMIT 1), '___none___') || '-%')
  );

-- Kebijakan hapus logo merchant
DROP POLICY IF EXISTS "Merchants can delete own branding assets" ON storage.objects;
CREATE POLICY "Merchants can delete own branding assets" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'merchant-branding'
    AND name LIKE ('logos/' || COALESCE((SELECT id::text FROM public.merchants WHERE user_id = auth.uid() LIMIT 1), '___none___') || '-%')
  );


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
