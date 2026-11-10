import { supabaseAdmin } from "@/integrations/supabase/client.server";

export * from "./security-helpers.server";

/**
 * Verifies whether a Supabase user holds the 'admin' role in public.user_roles.
 */
export async function isAdminUser(userId: string): Promise<boolean> {
  if (!userId) return false;
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();

  if (error) {
    console.error("[SECURITY] Gagal memeriksa role admin:", error.message);
    return false;
  }
  return Boolean(data);
}

/**
 * Enforces fail-closed Admin role check for privileged operational controls.
 */
export async function requireAdminUser(userId: string): Promise<void> {
  const allowed = await isAdminUser(userId);
  if (!allowed) {
    throw new Error("Akses ditolak: Endpoint ini khusus administrator berwenang.");
  }
}
