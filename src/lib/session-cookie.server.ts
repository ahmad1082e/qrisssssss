/**
 * Helper sesi berbasis cookie HttpOnly untuk lingkungan server.
 * Tanpa dependensi eksternal.
 */

export const SESSION_ACCESS_COOKIE = "falyzx_sb_access";
export const SESSION_REFRESH_COOKIE = "falyzx_sb_refresh";

/**
 * Parsing header Cookie menjadi objek. Aman terhadap format rusak.
 */
export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  if (!header) return {};
  const cookies: Record<string, string> = {};
  const pairs = header.split(";");
  for (const pair of pairs) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf("=");
    if (index === -1) continue;
    const key = trimmed.substring(0, index).trim();
    if (!key) continue;
    const value = trimmed.substring(index + 1).trim();
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

/**
 * Ambil token akses dari cookie, validasi format JWT dasar.
 */
export function readSessionAccessTokenFromCookieHeader(header: string | null | undefined): string | null {
  const cookies = parseCookieHeader(header);
  const token = cookies[SESSION_ACCESS_COOKIE];
  
  if (isValidJwtShape(token)) {
    return token;
  }
  
  return null;
}

/**
 * Validasi bentuk JWT dasar (maks 8192, 3 bagian base64url non-kosong).
 */
export function isValidJwtShape(token: string | null | undefined): token is string {
  if (!token || token.length > 8192) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  
  const base64UrlRegex = /^[A-Za-z0-9_-]+$/;
  return parts.every(part => part.length > 0 && base64UrlRegex.test(part));
}

/**
 * Buat array header Set-Cookie untuk sesi.
 */
export function buildSessionCookieHeaders(options: { 
  accessToken: string; 
  refreshToken?: string | null | undefined; 
  secure?: boolean | undefined;
}): string[] {
  const { accessToken, refreshToken, secure } = options;
  const headers: string[] = [];

  // Access token cookie
  const maxAge = accessTokenMaxAgeSeconds(accessToken);
  headers.push(serializeSessionCookie(SESSION_ACCESS_COOKIE, accessToken, { 
    maxAgeSeconds: maxAge !== null ? maxAge : undefined, 
    secure 
  }));

  // Refresh token cookie (hanya bila sah)
  if (refreshToken && refreshToken.length <= 8192) {
    headers.push(serializeSessionCookie(SESSION_REFRESH_COOKIE, refreshToken, { 
      maxAgeSeconds: 2592000, // 30 hari
      secure 
    }));
  }

  return headers;
}

/**
 * Buat array header Set-Cookie untuk menghapus sesi.
 */
export function buildClearSessionCookieHeaders(options: { secure?: boolean | undefined }): string[] {
  return [
    clearSessionCookie(SESSION_ACCESS_COOKIE, options),
    clearSessionCookie(SESSION_REFRESH_COOKIE, options),
  ];
}

/**
 * Serialize cookie ke string Set-Cookie.
 */
export function serializeSessionCookie(
  name: string, 
  value: string, 
  options?: { maxAgeSeconds?: number | undefined; secure?: boolean | undefined }
): string {
  let cookie = `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax`;
  if (options?.maxAgeSeconds !== undefined && options.maxAgeSeconds >= 0) {
    cookie += `; Max-Age=${Math.floor(options.maxAgeSeconds)}`;
  }
  if (options?.secure) {
    cookie += "; Secure";
  }
  return cookie;
}

/**
 * Buat string Set-Cookie untuk menghapus cookie.
 */
export function clearSessionCookie(name: string, options?: { secure?: boolean | undefined }): string {
  let cookie = `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  if (options?.secure) {
    cookie += "; Secure";
  }
  return cookie;
}

/**
 * Cek apakah URL menggunakan HTTPS.
 */
export function isSecureRequestUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Hitung sisa umur token dari klaim 'exp' JWT (detik).
 * Tidak memverifikasi tanda tangan.
 */
export function accessTokenMaxAgeSeconds(token: string | null | undefined, nowSeconds?: number): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  
  try {
    const payload = parts[1] ?? "";
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padding = "=".repeat((4 - (base64.length % 4)) % 4);
    const decoded = atob(base64 + padding);
    const data = JSON.parse(decoded);
    
    if (typeof data.exp !== "number") return null;
    
    const now = nowSeconds ?? Math.floor(Date.now() / 1000);
    const diff = data.exp - now;
    return diff > 0 ? Math.floor(diff) : null;
  } catch {
    return null;
  }
}
