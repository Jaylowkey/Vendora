import { useState } from "react";
import { ArrowLeft, LockKeyhole, ShieldCheck } from "lucide-react";
import { SUPABASE_ADMIN_TOKEN_KEY, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabaseAuth";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError("");
    try {
      if (!SUPABASE_PUBLISHABLE_KEY) throw new Error("Falta configurar VITE_SUPABASE_ANON_KEY no ambiente do site.");
      const response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.msg || data?.message || "Email ou palavra-passe incorrectos.");
      const role = data?.user?.app_metadata?.role;
      if (role !== "admin" && role !== "superadmin") {
        await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${data.access_token}` } }).catch(() => undefined);
        throw new Error("Esta conta não tem permissões de administrador.");
      }
      localStorage.setItem(SUPABASE_ADMIN_TOKEN_KEY, data.access_token);
      window.location.replace("/admin");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Não foi possível iniciar sessão."); }
    finally { setLoading(false); }
  }

  return <div className="flex min-h-screen items-center justify-center bg-[#f5f3ee] px-5 py-12 text-[#191917]"><div className="w-full max-w-md"><a href="/" className="mb-10 inline-flex items-center gap-2 text-xs font-bold text-black/45 hover:text-[#e95735]"><ArrowLeft className="h-4 w-4"/> Voltar à loja</a><div className="rounded-3xl border border-black/10 bg-white p-7 shadow-sm sm:p-9"><div className="mb-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f5d9d1] text-[#e95735]"><ShieldCheck className="h-6 w-6"/></div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#e95735]">Área reservada</p><h1 className="mt-2 font-display text-3xl font-semibold tracking-tight">Administração Vendora</h1><p className="mt-3 text-sm leading-6 text-black/50">Entre com a conta de administrador autorizada.</p><form onSubmit={submit} className="mt-8 space-y-5"><label className="block text-xs font-bold">Email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]" placeholder="admin@vendora..."/></label><label className="block text-xs font-bold">Palavra-passe<input type="password" required value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]" placeholder="A sua palavra-passe"/></label>{error && <p className="rounded-xl border border-[#e95735]/25 bg-[#fff2ee] px-4 py-3 text-xs leading-5 text-[#a13c27]">{error}</p>}<button disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#191917] text-sm font-bold text-white hover:bg-[#e95735] disabled:opacity-60">{loading ? "A validar…" : <><LockKeyhole className="h-4 w-4"/> Entrar no painel</>}</button></form><p className="mt-6 text-center text-[10px] leading-5 text-black/35">Acesso protegido pelo Supabase Auth. O registo público de administradores está desactivado.</p></div></div></div>;
}
