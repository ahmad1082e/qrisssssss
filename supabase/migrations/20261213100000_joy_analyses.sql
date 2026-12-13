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
