import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith('sb_publishable_') || value.startsWith('sb_secret_');
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    // New Supabase API keys are opaque strings, not bearer JWTs.
    if (isNewSupabaseApiKey(supabaseKey) && headers.get('Authorization') === `Bearer ${supabaseKey}`) {
      headers.delete('Authorization');
    }

    headers.set('apikey', supabaseKey);
    return fetch(input, { ...init, headers });
  };
}


// Tangkap tanda link recovery SEBELUM klien Supabase dibuat: klien
// membersihkan hash URL saat memproses link, jadi halaman reset yang
// membaca hash belakangan bisa salah menganggap link sah tidak terbaca.
if (typeof window !== 'undefined') {
  try {
    if (
      window.location.hash.includes('type=recovery') ||
      window.location.search.includes('type=recovery')
    ) {
      window.sessionStorage.setItem('falyzx-password-recovery', '1');
    }
  } catch {
    // sessionStorage tidak tersedia; event PASSWORD_RECOVERY tetap jalan.
  }
}

function createSupabaseClient() {
  const SUPABASE_URL = (
    import.meta.env['VITE_SUPABASE_URL'] ||
    process.env['VITE_SUPABASE_URL'] ||
    process.env['SUPABASE_URL']
  )?.trim();

  const SUPABASE_PUBLISHABLE_KEY = (
    import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
    import.meta.env['VITE_SUPABASE_ANON_KEY'] ||
    process.env['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
    process.env['VITE_SUPABASE_ANON_KEY'] ||
    process.env['SUPABASE_PUBLISHABLE_KEY'] ||
    process.env['SUPABASE_ANON_KEY']
  )?.trim();

  if (!SUPABASE_URL) {
    throw new Error('CRITICAL CONFIGURATION ERROR: VITE_SUPABASE_URL or SUPABASE_URL is missing from environment variables.');
  }

  if (!SUPABASE_PUBLISHABLE_KEY) {
    throw new Error('CRITICAL CONFIGURATION ERROR: VITE_SUPABASE_PUBLISHABLE_KEY or SUPABASE_PUBLISHABLE_KEY is missing from environment variables.');
  }

  const client = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: {
      fetch: createSupabaseFetch(SUPABASE_PUBLISHABLE_KEY),
    },
    auth: {
      // Sesi disimpan di localStorage browser (bawaan Supabase).
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      persistSession: true,
      autoRefreshToken: true,
    }
  });

  // Event recovery bisa terbit sebelum halaman reset sempat berlangganan;
  // tandai di sini supaya halaman tetap tahu sesi ini sesi recovery.
  if (typeof window !== 'undefined') {
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        try {
          window.sessionStorage.setItem('falyzx-password-recovery', '1');
        } catch {
          // Abaikan; halaman reset juga mendengar event yang sama.
        }
        return;
      }

      // Sinkronisasi cookie HttpOnly (Tahap 2)
      if (
        (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') &&
        session?.access_token
      ) {
        if (session.access_token !== _lastSyncedToken) {
          _lastSyncedToken = session.access_token;
          import('@/lib/session.functions').then(({ syncSessionCookie }) => {
            syncSessionCookie({
              data: {
                accessToken: session.access_token,
                refreshToken: session.refresh_token,
              },
            }).catch(() => {
              // Kegagalan sync tidak boleh mengganggu flow utama
            });
          });
        }
      } else if (event === 'SIGNED_OUT') {
        _lastSyncedToken = null;
        import('@/lib/session.functions').then(({ clearSessionCookies }) => {
          clearSessionCookies().catch(() => {});
        });
      }
    });
  }

  return client;
}

let _supabase: ReturnType<typeof createSupabaseClient> | undefined;
let _lastSyncedToken: string | null = null;

// Import the supabase client like this:
// import { supabase } from "@/integrations/supabase/client";
export const supabase = new Proxy({} as ReturnType<typeof createSupabaseClient>, {
  get(_, prop, receiver) {
    if (!_supabase) _supabase = createSupabaseClient();
    return Reflect.get(_supabase, prop, receiver);
  },
});

