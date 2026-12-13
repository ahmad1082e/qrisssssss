-- Antrean webhook keluar persisten (outbox).
-- Webhook merchant yang gagal terkirim setelah percobaan langsung disimpan
-- di tabel ini lalu dikirim ulang oleh worker cron di server
-- (scripts/falyzx-webhook-worker.mjs) dengan backoff, bukan hilang.
-- Payload disimpan persis seperti body yang pertama kali dikirim, termasuk
-- timestamp tanda tangannya, supaya retry tidak mengubah payload/header
-- x-factqris-*/signature. Secret webhook TIDAK disimpan di sini; worker
-- membaca webhook_secret dari public.api_keys saat mengirim.
-- dedupe_key unik mencegah antrean dobel untuk event invoice yang sama.
-- Tabel ini hanya untuk service_role: payload berisi data pelanggan.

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
-- Tanpa policy untuk anon/authenticated: hanya service_role yang bisa akses.

DROP TRIGGER IF EXISTS webhook_outbox_updated_at ON public.webhook_outbox;
CREATE TRIGGER webhook_outbox_updated_at BEFORE UPDATE ON public.webhook_outbox
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
