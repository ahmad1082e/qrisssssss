# Panduan Deploy FALYZX Gateway ke Vercel

Website ini memakai TanStack Start (SSR + server function). Bisa jalan di Vercel dengan preset Nitro `vercel`.

## 1. Siapkan kode

- Connect project ke GitHub dari Lovable (menu GitHub), lalu import repo di Vercel.

## 2. Import di Vercel

1. Buka https://vercel.com/new lalu pilih repo-nya.
2. Framework Preset: **Other** (file `vercel.json` sudah mengatur build).
3. Build Command sudah otomatis: `NITRO_PRESET=vercel npm run build`.

## 3. Environment Variables (wajib)

Tambahkan di Vercel → Project → Settings → Environment Variables (Production + Preview):

| Nama | Nilai |
| --- | --- |
| `VITE_SUPABASE_URL` | URL backend (lihat file `.env` project) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable key |
| `VITE_SUPABASE_PROJECT_ID` | project id |
| `SUPABASE_URL` | sama dengan VITE_SUPABASE_URL |
| `SUPABASE_PUBLISHABLE_KEY` | sama dengan VITE_SUPABASE_PUBLISHABLE_KEY |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key backend (rahasia, hanya server) |

Tanpa variabel server (`SUPABASE_*`) fitur invoice/ingest notifikasi tidak jalan.

## 4. Setelah deploy

1. Catat domain Vercel, misal `https://falyzxgateway.vercel.app`.
2. Di app Android FALYZX Gateway, ganti **Server URL** ke domain itu.
4. Endpoint publik yang dipakai app: `/api/public/app/login`, `/api/public/ingest/notification`, `/api/public/app-version`.

## Catatan

- Deploy dari Lovable (`domain produksi`) tetap jalan tanpa perubahan; `vercel.json` hanya dipakai Vercel.
- Kalau build gagal karena Node, set Node.js Version = 22 di Vercel Settings.
