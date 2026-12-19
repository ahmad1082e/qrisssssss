import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";

/**
 * Sinkronisasi sesi browser ke HttpOnly cookie.
 * Dipanggil dari client side onAuthStateChange.
 */
export const syncSessionCookie = createServerFn({ method: "POST" })
  .validator((input: { accessToken: string; refreshToken?: string | null }) =>
    z.object({
      accessToken: z.string().min(1).max(8192),
      refreshToken: z.string().max(8192).optional().nullish(),
    }).parse(input)
  )
  .handler(async ({ data }) => {
    const { isValidJwtShape, buildSessionCookieHeaders, isSecureRequestUrl } = await import("./session-cookie.server");
    
    if (!isValidJwtShape(data.accessToken)) {
      throw new Error("Unauthorized: Invalid token format");
    }

    // Validasi token ke Supabase SEBELUM set cookie
    const { createClient } = await import("@supabase/supabase-js");
    
    const SUPABASE_URL = (
      process.env["SUPABASE_URL"] ||
      process.env["VITE_SUPABASE_URL"]
    )?.trim();

    const SUPABASE_PUBLISHABLE_KEY = (
      process.env["SUPABASE_PUBLISHABLE_KEY"] ||
      process.env["SUPABASE_ANON_KEY"] ||
      process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
      process.env["VITE_SUPABASE_ANON_KEY"]
    )?.trim();

    if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
      throw new Error("Server configuration error");
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: claimsData, error } = await supabase.auth.getClaims(data.accessToken);
    
    if (error || !claimsData?.claims?.sub) {
      throw new Error("Unauthorized: Invalid token");
    }

    const secure = isSecureRequestUrl(getRequest()?.url);
    setResponseHeader(
      "Set-Cookie",
      buildSessionCookieHeaders({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        secure,
      })
    );

    return { ok: true };
  });

/**
 * Hapus HttpOnly session cookies.
 */
export const clearSessionCookies = createServerFn({ method: "POST" })
  .handler(async () => {
    const { buildClearSessionCookieHeaders, isSecureRequestUrl } = await import("./session-cookie.server");
    
    const secure = isSecureRequestUrl(getRequest()?.url);
    setResponseHeader("Set-Cookie", buildClearSessionCookieHeaders({ secure }));

    return { ok: true };
  });
