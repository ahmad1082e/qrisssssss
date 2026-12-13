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
