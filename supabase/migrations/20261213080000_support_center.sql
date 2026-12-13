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
