import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";

export type AuthenticatedUser = {
  id: number;
  openId: string;
  name: string;
  email: string | null;
  loginMethod: string | null;
  teamRole: string | null;
  role: "user" | "admin" | "superadmin";
  createdAt: Date;
  updatedAt: Date;
  lastSignedIn: Date;
};

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: AuthenticatedUser | null;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: AuthenticatedUser | null = null;
  const authorization = opts.req.headers.authorization;
  const token = typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "https://bglkxgbgubtvbzvmknox.supabase.co").replace(/\/+$/, "");
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_Bn3xEbRjUXCanCh1dT7ucg_zdIxs7gJ";

  if (token && publishableKey) {
    try {
      const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const authUser = await response.json();
        const rawRole = authUser?.app_metadata?.role;
        const role = rawRole === "superadmin" ? "superadmin" : rawRole === "admin" ? "admin" : "user";
        const now = new Date();
        user = {
          id: 0,
          openId: String(authUser.id),
          name: authUser.user_metadata?.full_name || authUser.email || "Vendora user",
          email: authUser.email ?? null,
          loginMethod: "supabase",
          teamRole: null,
          role,
          createdAt: authUser.created_at ? new Date(authUser.created_at) : now,
          updatedAt: now,
          lastSignedIn: authUser.last_sign_in_at ? new Date(authUser.last_sign_in_at) : now,
        };
      }
    } catch (error) {
      console.warn("[Auth] Supabase session validation failed", error instanceof Error ? error.message : "unknown error");
    }
  }
  return { req: opts.req, res: opts.res, user };
}
