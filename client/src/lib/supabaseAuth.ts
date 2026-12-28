export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://bglkxgbgubtvbzvmknox.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_Bn3xEbRjUXCanCh1dT7ucg_zdIxs7gJ";
export const SUPABASE_ADMIN_TOKEN_KEY = "vendora_admin_access_token";

export type VendoraAdminUser = { id: string; email: string; name: string; role: "admin" | "superadmin" };

export async function getSupabaseAdminUser(token: string): Promise<VendoraAdminUser | null> {
  if (!SUPABASE_PUBLISHABLE_KEY || !token) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  const user = await response.json();
  const role = user?.app_metadata?.role;
  if (role !== "admin" && role !== "superadmin") return null;
  return { id: user.id, email: user.email, name: user.user_metadata?.full_name || user.email, role };
}
