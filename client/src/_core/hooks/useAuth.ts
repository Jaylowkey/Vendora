import { useCallback, useEffect, useState } from "react";
import { getSupabaseAdminUser, SUPABASE_ADMIN_TOKEN_KEY, type VendoraAdminUser } from "@/lib/supabaseAuth";

type UseAuthOptions = { redirectOnUnauthenticated?: boolean; redirectPath?: string };

export function useAuth(options?: UseAuthOptions) {
  const [user, setUser] = useState<VendoraAdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem(SUPABASE_ADMIN_TOKEN_KEY) || "";
      const current = await getSupabaseAdminUser(token);
      setUser(current);
      if (token && !current) localStorage.removeItem(SUPABASE_ADMIN_TOKEN_KEY);
      setError(null);
    } catch (cause) {
      setUser(null);
      setError(cause instanceof Error ? cause : new Error("Falha ao validar sessão"));
    } finally { setLoading(false); }
  }, []);

  const logout = useCallback(async () => {
    const token = localStorage.getItem(SUPABASE_ADMIN_TOKEN_KEY);
    if (token) {
      const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = await import("@/lib/supabaseAuth");
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` } }).catch(() => undefined);
    }
    localStorage.removeItem(SUPABASE_ADMIN_TOKEN_KEY);
    setUser(null);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!options?.redirectOnUnauthenticated || loading || user || error || typeof window === "undefined") return;
    if (window.location.pathname === options.redirectPath) return;
    window.location.replace(options.redirectPath || "/admin/login");
  }, [options?.redirectOnUnauthenticated, options?.redirectPath, loading, user, error]);

  return { user, loading, error, isAuthenticated: Boolean(user), refresh, logout };
}
