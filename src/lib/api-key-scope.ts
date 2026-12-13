/**
 * Scope & environment API key (logika murni, dipakai server + tes).
 *
 * Sumber kebenaran adalah baris api_keys di server (kolom environment/
 * scopes/expires_at/device_id dari migration 20261214000000), BUKAN teks
 * yang dikirim pemanggil. Selama migration belum jalan, environment
 * diturunkan dari key_prefix yang disimpan server saat key dibuat
 * (csk_test_ = sandbox) dan scope default kompatibel:
 * - key sandbox: hanya operasi invoice sandbox (environment dicek terpisah),
 *   tidak pernah ingest notifikasi live.
 * - key forwarder Android (label "Android: ..." diterbitkan app login):
 *   hanya ingest + heartbeat perangkat. APK memang hanya memakai itu.
 * - key live lama lain: scope penuh lama (invoice + ingest) supaya
 *   integrasi MacroDroid/API yang sah tidak putus.
 */

export type KeyEnvironment = "live" | "sandbox";

export const API_KEY_SCOPES = [
  "invoices:create",
  "invoices:read",
  "invoices:cancel",
  "balance:read",
  "ingest:write",
  "device:heartbeat",
] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export type ApiKeyRowLike = {
  key_prefix?: string | null;
  label?: string | null;
  environment?: string | null | undefined;
  scopes?: unknown;
  expires_at?: string | null;
  device_id?: string | null;
};

export type ResolvedKeyAccess = {
  environment: KeyEnvironment;
  scopes: ApiKeyScope[];
  expiresAt: string | null;
  deviceId: string | null;
  isForwarder: boolean;
};

export function isForwarderKeyLabel(label: string | null | undefined): boolean {
  return /^Android:/i.test((label ?? "").trim());
}

export function defaultScopesFor(
  environment: KeyEnvironment,
  label: string | null | undefined,
): ApiKeyScope[] {
  if (environment === "sandbox") {
    return ["invoices:create", "invoices:read", "invoices:cancel", "balance:read"];
  }
  if (isForwarderKeyLabel(label)) {
    return ["ingest:write", "device:heartbeat"];
  }
  return [...API_KEY_SCOPES];
}

function parseScopes(raw: unknown): ApiKeyScope[] | null {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      list = raw.split(",");
    }
  }
  if (!Array.isArray(list)) return null;
  const scopes = list.filter((s): s is ApiKeyScope =>
    (API_KEY_SCOPES as readonly string[]).includes(String(s).trim()),
  );
  return scopes.length > 0 ? scopes : null;
}

export function resolveKeyAccess(row: ApiKeyRowLike): ResolvedKeyAccess {
  const colEnv = (row.environment ?? "").trim().toLowerCase();
  const environment: KeyEnvironment =
    colEnv === "sandbox" || colEnv === "test"
      ? "sandbox"
      : colEnv === "live"
        ? "live"
        : (row.key_prefix ?? "").startsWith("csk_test_")
          ? "sandbox"
          : "live";
  const scopes = parseScopes(row.scopes) ?? defaultScopesFor(environment, row.label);
  // Sandbox tidak pernah boleh ingest, apa pun isi kolom scopes lama.
  const safeScopes =
    environment === "sandbox"
      ? scopes.filter((s) => s !== "ingest:write" && s !== "device:heartbeat")
      : scopes;
  return {
    environment,
    scopes: safeScopes,
    expiresAt: row.expires_at ?? null,
    deviceId: row.device_id?.trim() ? row.device_id.trim() : null,
    isForwarder: isForwarderKeyLabel(row.label),
  };
}

export function keyHasScope(access: ResolvedKeyAccess, scope: ApiKeyScope): boolean {
  return access.scopes.includes(scope);
}

export function isKeyExpired(access: ResolvedKeyAccess, now: Date = new Date()): boolean {
  if (!access.expiresAt) return false;
  const t = Date.parse(access.expiresAt);
  return !Number.isNaN(t) && t <= now.getTime();
}

/** Marker teks sandbox lama; hanya label tampilan/kompatibilitas data lama. */
export function hasSandboxTextMarker(row: {
  description?: string | null | undefined;
  external_id?: string | null | undefined;
}): boolean {
  return (
    Boolean(row.description?.includes("[SANDBOX]")) ||
    Boolean(row.external_id?.trim().toUpperCase().startsWith("SANDBOX"))
  );
}

/**
 * Environment invoice: kolom server `environment` menang bila ada.
 * Baris lama (sebelum migration) memakai marker yang dulu ditulis server
 * saat pembuatan sandbox; input live sekarang ditolak/dibersihkan dari
 * marker itu sehingga tidak bisa dipalsukan lagi.
 */
export function invoiceEnvironment(row: {
  environment?: string | null | undefined;
  description?: string | null | undefined;
  external_id?: string | null | undefined;
}): KeyEnvironment {
  const col = (row.environment ?? "").trim().toLowerCase();
  if (col === "sandbox" || col === "test") return "sandbox";
  if (col === "live") return "live";
  return hasSandboxTextMarker(row) ? "sandbox" : "live";
}

export function isSandboxInvoice(row: {
  environment?: string | null | undefined;
  description?: string | null | undefined;
  external_id?: string | null | undefined;
}): boolean {
  return invoiceEnvironment(row) === "sandbox";
}

/** Key hanya boleh menyentuh invoice dengan environment yang sama. */
export function keyCanAccessInvoice(
  access: ResolvedKeyAccess,
  invoice: { environment?: string | null | undefined; description?: string | null | undefined; external_id?: string | null },
): boolean {
  return invoiceEnvironment(invoice) === access.environment;
}

/**
 * Bersihkan marker sandbox dari input live. Mengembalikan teks tanpa
 * marker; pemanggil live memakai hasil ini, pemanggil sandbox memakai
 * penanda dari server (bukan dari pengguna).
 */
export function stripSandboxMarkers(input: {
  description?: string | null | undefined;
  externalId?: string | null | undefined;
}): { description: string | null; externalId: string | null; hadMarker: boolean } {
  const hadMarker = hasSandboxTextMarker({
    description: input.description,
    external_id: input.externalId,
  });
  const description = input.description
    ? input.description.replace(/\[SANDBOX\]/gi, "").replace(/\s{2,}/g, " ").trim() || null
    : null;
  let externalId = input.externalId?.trim() || null;
  if (externalId && /^SANDBOX[-_]?/i.test(externalId)) {
    externalId = externalId.replace(/^SANDBOX[-_]?/i, "").trim() || null;
  }
  return { description, externalId, hadMarker };
}

/** Penanda sandbox yang ditulis server (label tampilan + kompatibilitas). */
export function sandboxTaggedFields(input: {
  description?: string | null | undefined;
  externalId?: string | null | undefined;
  fallbackSuffix: string;
}): { description: string; externalId: string } {
  const clean = stripSandboxMarkers(input);
  return {
    description: `[SANDBOX] ${clean.description || "Sandbox Payment Test"}`.slice(0, 160),
    externalId: `SANDBOX-${clean.externalId || input.fallbackSuffix}`.slice(0, 80),
  };
}
