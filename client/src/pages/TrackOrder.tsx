import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Clipboard, Copy, Mail, Package, Search, ShieldCheck, Truck } from "lucide-react";

type TrackingEvent = { status: string; title: string; description: string | null; location: string | null; occurred_at: string };
type TrackedOrder = {
  reference: string;
  tracking_number: string;
  order_status: string;
  payment_status: string;
  amount: number;
  currency: string;
  created_at: string;
  updated_at: string;
  tracking_carrier: string | null;
  tracking_url: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  items: Array<{ name: string; quantity: number; unit_price: number }>;
  events: TrackingEvent[];
};
type HistoryOrder = { reference: string; tracking_number: string; order_status: string; payment_status: string; amount: number; created_at: string; updated_at: string };

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://bglkxgbgubtvbzvmknox.supabase.co";
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_Bn3xEbRjUXCanCh1dT7ucg_zdIxs7gJ";
const statusLabels: Record<string, string> = { new: "Recebida", confirmed: "Confirmada", preparing: "Em preparação", shipped: "Enviada", in_transit: "Em trânsito", out_for_delivery: "Saiu para entrega", delivered: "Entregue", cancelled: "Cancelada" };
const money = (amount: number) => `${Number(amount).toLocaleString("pt-MZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;
const dateTime = (value: string) => new Intl.DateTimeFormat("pt-MZ", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));

async function supabaseRequest<T>(path: string, body: unknown, token?: string): Promise<T> {
  if (!SUPABASE_KEY) throw new Error("A configuração pública do Supabase ainda não foi adicionada ao site.");
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.msg || data?.message || data?.hint || "Não foi possível concluir o pedido. Tente novamente.");
  return data as T;
}

export default function TrackOrder() {
  const [trackingNumber, setTrackingNumber] = useState("");
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [history, setHistory] = useState<HistoryOrder[]>([]);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [emailStep, setEmailStep] = useState<"email" | "otp" | "history">("email");
  const [mode, setMode] = useState<"tracking" | "history">("tracking");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  async function track(number = trackingNumber) {
    setLoading(true); setMessage(""); setOrder(null);
    try {
      const normalizedNumber = number.replace(/[^a-zA-Z0-9-]/g, "").toUpperCase();
      if (normalizedNumber.length < 10 || normalizedNumber.length > 40) {
        setMessage("Introduza um número de rastreio válido. O código tem entre 10 e 40 caracteres.");
        return;
      }
      const result = await supabaseRequest<TrackedOrder | null>("/rest/v1/rpc/track_order", { p_tracking_number: normalizedNumber });
      if (!result) { setMessage("Não encontrámos uma encomenda com esse número. Confirme os caracteres e tente novamente."); return; }
      setOrder(result);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Erro ao consultar a encomenda."); }
    finally { setLoading(false); }
  }

  async function requestCode(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setMessage("");
    try {
      await supabaseRequest("/auth/v1/otp", { email: email.trim().toLowerCase(), create_user: true });
      setEmailStep("otp"); setMessage("Enviámos um código de verificação para o seu email. Verifique também a pasta de spam.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível enviar o código."); }
    finally { setLoading(false); }
  }

  async function verifyEmail(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setMessage("");
    try {
      const session = await supabaseRequest<{ access_token: string }>("/auth/v1/verify", { email: email.trim().toLowerCase(), token: otp.trim(), type: "email" });
      setAccessToken(session.access_token);
      const rows = await supabaseRequest<HistoryOrder[]>("/rest/v1/rpc/get_verified_email_order_history", {}, session.access_token);
      setHistory(rows || []); setEmailStep("history");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Código inválido ou expirado."); }
    finally { setLoading(false); }
  }

  async function copyTracking(value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setMessage("Não foi possível copiar automaticamente. Seleccione o número e copie-o manualmente."); }
  }

  return <div className="min-h-screen bg-[#f8f6f1] text-[#191917]">
    <header className="border-b border-black/10 px-5 py-5 sm:px-8"><div className="mx-auto flex max-w-[1100px] items-center justify-between"><a href="/" className="font-display text-2xl font-bold tracking-[-0.08em]">vend<span className="text-[#e95735]">o</span>ra<span className="text-[#e95735]">.</span></a><a href="/" className="inline-flex items-center gap-2 text-xs font-bold text-black/50 hover:text-[#e95735]"><ArrowLeft className="h-4 w-4"/> Voltar à loja</a></div></header>
    <main className="mx-auto max-w-[900px] px-5 py-12 sm:px-8 sm:py-16">
      <div className="mb-9 text-center"><div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#f5d9d1] text-[#e95735]"><Truck className="h-6 w-6"/></div><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Acompanhamento</p><h1 className="font-display text-4xl font-medium tracking-[-0.06em] sm:text-5xl">Onde está a sua encomenda?</h1><p className="mx-auto mt-4 max-w-[570px] text-sm leading-7 text-black/55">Acompanhe o estado da entrega sem criar uma conta. Use o número de rastreio ou consulte o seu histórico através do email da compra.</p></div>
      <div className="mb-6 flex rounded-full border border-black/10 bg-white p-1"><button onClick={() => { setMode("tracking"); setMessage(""); }} className={`flex-1 rounded-full px-4 py-3 text-xs font-bold transition ${mode === "tracking" ? "bg-[#191917] text-white" : "text-black/50"}`}><Package className="mr-2 inline h-4 w-4"/> Número de rastreio</button><button onClick={() => { setMode("history"); setMessage(""); }} className={`flex-1 rounded-full px-4 py-3 text-xs font-bold transition ${mode === "history" ? "bg-[#191917] text-white" : "text-black/50"}`}><Mail className="mr-2 inline h-4 w-4"/> Histórico por email</button></div>
      {mode === "tracking" ? <section className="rounded-3xl border border-black/10 bg-white p-5 sm:p-8"><form onSubmit={(event) => { event.preventDefault(); void track(); }} className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end"><label className="block min-w-0 text-xs font-bold">Número de rastreio<input value={trackingNumber} onChange={event => { setTrackingNumber(event.target.value.replace(/[^a-zA-Z0-9-]/g, "").toUpperCase()); setMessage(""); }} placeholder="Ex.: VND-1A2B3C4D…" minLength={10} maxLength={40} pattern="[A-Za-z0-9-]{10,40}" autoComplete="off" autoCapitalize="characters" spellCheck={false} required className="mt-2 h-14 w-full min-w-0 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-semibold uppercase tracking-wide outline-none transition focus:border-[#e95735] focus:ring-2 focus:ring-[#e95735]/10"/></label><button disabled={loading || trackingNumber.length < 10} className="inline-flex h-14 items-center justify-center gap-2 rounded-xl bg-[#e95735] px-7 text-sm font-bold text-white transition hover:bg-[#ca4328] disabled:cursor-not-allowed disabled:opacity-50">{loading ? "A consultar…" : <>Consultar encomenda <Search className="h-4 w-4"/></>}</button></form><div className="mt-4 flex flex-wrap items-start gap-2 text-xs leading-6 text-black/45"><span className="rounded-full bg-[#f8f6f1] px-3 py-1 font-mono font-bold text-black/60">VND-…</span><p>Encontre este código na confirmação da compra ou no histórico enviado para o seu email. Pode colar o código completo, com ou sem espaços.</p></div></section> : <section className="rounded-3xl border border-black/10 bg-white p-5 sm:p-8">{emailStep === "email" && <form onSubmit={requestCode} className="space-y-4"><div><h2 className="font-display text-2xl font-semibold">Consultar histórico de compras</h2><p className="mt-2 text-sm leading-6 text-black/50">Introduza o mesmo email usado nas compras. Enviaremos um código de verificação — não precisa de criar palavra-passe nem conta manualmente.</p></div><label className="block text-xs font-bold">Email usado na compra<input type="email" value={email} onChange={event => setEmail(event.target.value)} required placeholder="nome@email.com" className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]"/></label><button disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#191917] text-sm font-bold text-white disabled:opacity-60">{loading ? "A enviar código…" : <>Enviar código <ArrowRight className="h-4 w-4"/></>}</button></form>}{emailStep === "otp" && <form onSubmit={verifyEmail} className="space-y-4"><h2 className="font-display text-2xl font-semibold">Verifique o seu email</h2><p className="text-sm leading-6 text-black/50">Introduza o código enviado para <strong>{email}</strong>.</p><input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, ""))} required placeholder="Código de verificação" className="h-14 w-full rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-center text-xl font-bold tracking-[0.35em] outline-none focus:border-[#e95735]"/><button disabled={loading} className="h-12 w-full rounded-full bg-[#e95735] text-sm font-bold text-white disabled:opacity-60">{loading ? "A verificar…" : "Verificar e consultar histórico"}</button><button type="button" onClick={() => { setEmailStep("email"); setOtp(""); }} className="w-full text-xs font-bold text-black/45">Alterar email</button></form>}{emailStep === "history" && <div><div className="mb-5 flex items-center justify-between"><div><h2 className="font-display text-2xl font-semibold">As suas encomendas</h2><p className="mt-1 text-xs text-black/45">Histórico verificado para {email}</p></div><button onClick={() => { setAccessToken(""); setEmailStep("email"); setHistory([]); }} className="text-xs font-bold text-[#e95735]">Terminar</button></div>{history.length ? <div className="space-y-3">{history.map(item => <div key={item.reference} className="rounded-2xl border border-black/10 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-bold">{item.reference}</span><span className="rounded-full bg-[#f5d9d1] px-3 py-1 text-[10px] font-bold text-[#a13c27]">{statusLabels[item.order_status] || item.order_status}</span></div><div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-black/50"><span>{dateTime(item.created_at)} · {money(item.amount)}</span><button onClick={() => { setTrackingNumber(item.tracking_number); setMode("tracking"); void track(item.tracking_number); }} className="font-bold text-[#e95735]">Acompanhar pedido <ArrowRight className="ml-1 inline h-3 w-3"/></button></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f8f6f1] px-3 py-2"><span className="font-mono text-xs font-bold">{item.tracking_number}</span><button onClick={() => void copyTracking(item.tracking_number)} className="inline-flex items-center gap-1 text-[10px] font-bold"><Copy className="h-3 w-3"/> Copiar</button></div></div>)}</div> : <p className="rounded-xl bg-[#f8f6f1] p-5 text-sm text-black/50">Ainda não encontrámos encomendas associadas a este email.</p>}</div>}</section>}
      {message && <div className="mt-5 rounded-2xl border border-[#e95735]/25 bg-[#fff2ee] px-4 py-3 text-sm leading-6 text-[#a13c27]">{message}</div>}
      {order && <section className="mt-6 rounded-3xl border border-black/10 bg-white p-5 sm:p-8"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#e95735]">Estado da encomenda</p><h2 className="mt-2 font-display text-3xl font-semibold">{statusLabels[order.order_status] || order.order_status}</h2><p className="mt-2 text-xs text-black/45">Pedido {order.reference} · {dateTime(order.created_at)}</p></div><span className="rounded-full bg-[#e8f6ed] px-3 py-2 text-[10px] font-bold text-[#2d754b]">Pagamento: {order.payment_status === "completed" ? "Confirmado" : order.payment_status === "pending" ? "Pendente" : order.payment_status}</span></div><div className="mt-6 rounded-2xl bg-[#191917] p-5 text-white"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/50">Número de rastreio</p><div className="mt-2 flex flex-wrap items-center justify-between gap-3"><span className="font-mono text-lg font-bold tracking-wider">{order.tracking_number}</span><button onClick={() => void copyTracking(order.tracking_number)} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#191917]"><Clipboard className="h-3.5 w-3.5"/>{copied ? "Copiado" : "Copiar número"}</button></div></div><div className="mt-7 grid gap-8 md:grid-cols-[1fr_0.8fr]"><div><h3 className="mb-4 text-sm font-bold">Movimentação</h3>{order.events.length ? <ol className="space-y-4">{order.events.map((event, index) => <li key={`${event.status}-${event.occurred_at}`} className="flex gap-3"><span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${index === order.events.length - 1 ? "bg-[#e95735] text-white" : "bg-[#f5d9d1] text-[#a13c27]"}`}>{index === order.events.length - 1 ? <Truck className="h-3.5 w-3.5"/> : <Check className="h-3.5 w-3.5"/>}</span><div><p className="text-sm font-bold">{event.title}</p>{event.description && <p className="mt-1 text-xs leading-5 text-black/50">{event.description}</p>}<p className="mt-1 text-[10px] text-black/35">{dateTime(event.occurred_at)}{event.location ? ` · ${event.location}` : ""}</p></div></li>)}</ol> : <p className="text-sm text-black/45">Ainda não há actualizações de transporte.</p>}</div><div><h3 className="mb-4 text-sm font-bold">Resumo da compra</h3><div className="space-y-3">{order.items.map((item, index) => <div key={`${item.name}-${index}`} className="flex justify-between gap-3 text-xs"><span className="text-black/55">{item.name} × {item.quantity}</span><strong>{money(Number(item.unit_price) * item.quantity)}</strong></div>)}</div><div className="mt-4 flex justify-between border-t border-black/10 pt-4 text-sm"><span className="font-bold">Total</span><strong>{money(Number(order.amount))}</strong></div>{order.tracking_carrier && <p className="mt-4 text-xs text-black/50">Transportadora: <strong>{order.tracking_carrier}</strong></p>}{order.tracking_url && <a href={order.tracking_url} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[#e95735]">Rastrear na transportadora <ArrowRight className="h-3 w-3"/></a>}</div></div><div className="mt-7 flex items-start gap-3 rounded-2xl bg-[#f8f6f1] p-4 text-xs leading-6 text-black/55"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#3d9463]"/>Guarde o número de rastreio. Pode voltar a esta página a qualquer momento e usá-lo para consultar o estado da entrega, sem iniciar sessão.</div></section>}
      <section className="mt-8 rounded-3xl border border-black/10 bg-white p-5 sm:p-7"><h3 className="font-display text-xl font-semibold">Como pode acompanhar?</h3><div className="mt-4 grid gap-4 sm:grid-cols-2"><div className="flex gap-3"><Package className="h-5 w-5 shrink-0 text-[#e95735]"/><div><p className="text-sm font-bold">Número de rastreio</p><p className="mt-1 text-xs leading-5 text-black/50">Use o código recebido após a compra. É a forma mais rápida e não exige autenticação.</p></div></div><div className="flex gap-3"><Mail className="h-5 w-5 shrink-0 text-[#e95735]"/><div><p className="text-sm font-bold">Email da compra</p><p className="mt-1 text-xs leading-5 text-black/50">Peça um código de verificação no email usado no checkout para consultar o histórico completo.</p></div></div></div></section>
    </main>
    <footer className="border-t border-black/10 px-5 py-7 text-center text-xs text-black/40">© 2026 Vendora. Feito para cuidar melhor.</footer>
  </div>;
}
