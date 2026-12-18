import { createMiddleware } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from './types'
import { readSessionAccessTokenFromCookieHeader } from '../../lib/session-cookie.server'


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

export const requireSupabaseAuth = createMiddleware({ type: 'function' }).server(
  async ({ next }) => {
    
    const SUPABASE_URL = (
      process.env['SUPABASE_URL'] ||
      process.env['VITE_SUPABASE_URL']
    )?.trim();

    const SUPABASE_PUBLISHABLE_KEY = (
      process.env['SUPABASE_PUBLISHABLE_KEY'] ||
      process.env['SUPABASE_ANON_KEY'] ||
      process.env['VITE_SUPABASE_PUBLISHABLE_KEY'] ||
      process.env['VITE_SUPABASE_ANON_KEY']
    )?.trim();

    if (!SUPABASE_URL) {
      throw new Error('CRITICAL CONFIGURATION ERROR: SUPABASE_URL or VITE_SUPABASE_URL is missing from environment variables.');
    }

    if (!SUPABASE_PUBLISHABLE_KEY) {
      throw new Error('CRITICAL CONFIGURATION ERROR: SUPABASE_PUBLISHABLE_KEY or SUPABASE_ANON_KEY is missing from environment variables.');
    }
    
    const request = getRequest();

    if (!request?.headers) {
      throw new Error('Unauthorized: No request headers available');
    }

    const authHeader = request.headers.get('authorization');
    let token: string | null = null;

    if (authHeader) {
      if (!authHeader.startsWith('Bearer ')) {
        throw new Error('Unauthorized: Only Bearer tokens are supported');
      }
      token = authHeader.replace('Bearer ', '');
    } else {
      token = readSessionAccessTokenFromCookieHeader(request.headers.get('cookie'));
    }

    if (!token) {
      if (!authHeader) {
        throw new Error('Unauthorized: No authorization header provided');
      }
      throw new Error('Unauthorized: No token provided');
    }

    if (token.split('.').length !== 3) {
      throw new Error('Unauthorized: Invalid token');
    }

    const supabase = createClient<Database>(
      SUPABASE_URL!,
      SUPABASE_PUBLISHABLE_KEY!,
      {
        global: {
          fetch: createSupabaseFetch(SUPABASE_PUBLISHABLE_KEY!),
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const { data, error } = await supabase.auth.getClaims(token);
    if (error || !data?.claims) {
      throw new Error('Unauthorized: Invalid token');
    }

    if (!data.claims.sub) {
      throw new Error('Unauthorized: No user ID found in token');
    }

    return next({
      context: {
        supabase,
        userId: data.claims.sub,
        claims: data.claims,
      },
    });
  },
);
