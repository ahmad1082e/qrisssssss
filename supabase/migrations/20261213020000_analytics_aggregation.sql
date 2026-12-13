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
