-- Riwayat perubahan status tagihan yang sungguhan.
--
-- Sampai migration ini dijalankan, dashboard menurunkan riwayat dari
-- timestamp yang sudah ada (created_at, paid_at, expires_at) dan menandai
-- waktu yang tidak tercatat apa adanya. Setelah migration ini jalan,
-- trigger di bawah mencatat setiap perubahan status sejak saat itu;
-- baris lama tidak diisi mundur karena waktunya memang tidak tercatat.
--
-- Jalankan manual di Supabase SQL Editor. Kode aplikasi membaca tabel ini
-- secara opsional: bila tabel belum ada, dashboard tetap jalan dengan
-- riwayat turunan.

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
