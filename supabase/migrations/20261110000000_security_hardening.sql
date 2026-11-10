-- Security Hardening Migration (Non-destructive to existing data)
-- 1. Close anonymous read access to public.invoices (prevents unauthenticated table dump).
-- 2. Revoke direct UPDATE on public.invoices from authenticated users (all status changes must pass audited server logic).
-- 3. Restrict merchant-branding Storage object writes strictly to each merchant's own logo prefix.
-- 4. Revoke unused anonymous privileges across sensitive tables.

REVOKE ALL ON public.merchants FROM anon;
REVOKE ALL ON public.api_keys FROM anon;
REVOKE ALL ON public.notification_events FROM anon;
REVOKE ALL ON public.webhook_deliveries FROM anon;
REVOKE ALL ON public.user_roles FROM anon;
REVOKE ALL ON public.profiles FROM anon;

DROP POLICY IF EXISTS "invoices anon read by ref" ON public.invoices;
REVOKE SELECT ON public.invoices FROM anon;

DROP POLICY IF EXISTS "invoices update own" ON public.invoices;
REVOKE UPDATE ON public.invoices FROM authenticated;

DROP POLICY IF EXISTS "Merchants can upload own branding assets" ON storage.objects;
CREATE POLICY "Merchants can upload own branding assets" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'merchant-branding'
    AND name LIKE ('logos/' || COALESCE((SELECT id::text FROM public.merchants WHERE user_id = auth.uid() LIMIT 1), '___none___') || '-%')
  );

DROP POLICY IF EXISTS "Merchants can update own branding assets" ON storage.objects;
CREATE POLICY "Merchants can update own branding assets" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'merchant-branding'
    AND name LIKE ('logos/' || COALESCE((SELECT id::text FROM public.merchants WHERE user_id = auth.uid() LIMIT 1), '___none___') || '-%')
  );

DROP POLICY IF EXISTS "Merchants can delete own branding assets" ON storage.objects;
CREATE POLICY "Merchants can delete own branding assets" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'merchant-branding'
    AND name LIKE ('logos/' || COALESCE((SELECT id::text FROM public.merchants WHERE user_id = auth.uid() LIMIT 1), '___none___') || '-%')
  );
