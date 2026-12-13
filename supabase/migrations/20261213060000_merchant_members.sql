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
