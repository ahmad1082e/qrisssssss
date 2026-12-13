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
