import { useMemo, useState } from "react";
import { Search } from "lucide-react";

type PaymentAttempt = {
  id: string;
  order_reference: string | null;
  payment_method: "mpesa" | "emola";
  amount: number | string;
  status: "attempted" | "pending" | "completed" | "failed";
  provider_code: string | null;
  failure_reason: string | null;
  created_at: string;
};

export default function PaymentAttemptManager({ attempts }: { attempts: PaymentAttempt[] }) {
  const [filter, setFilter] = useState("Todas");
  const [query, setQuery] = useState("");
  const counts = useMemo(() => ({
    attempted: attempts.filter(item => item.status === "attempted").length,
    pending: attempts.filter(item => item.status === "pending").length,
    completed: attempts.filter(item => item.status === "completed").length,
    failed: attempts.filter(item => item.status === "failed").length,
  }), [attempts]);
  const visible = attempts.filter(item => {
    const matchesFilter = filter === "Todas" || item.status === filter;
    const search = [item.order_reference || "", item.provider_code || "", item.failure_reason || ""].join(" ").toLowerCase();
    return matchesFilter && search.includes(query.toLowerCase());
  });
  const labels: Record<PaymentAttempt["status"], string> = {
    attempted: "Tentativa", pending: "Pendente", completed: "Concluído", failed: "Falhado",
  };
  return <>
    <div className="mb-8"><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Monitorização</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em]">Pagamentos</h2><p className="mt-3 text-sm text-black/50">Histórico de tentativas de checkout, confirmações e falhas registadas pelo servidor.</p></div>
    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {([["Tentativas", counts.attempted], ["Pendentes", counts.pending], ["Concluídos", counts.completed], ["Falhados", counts.failed]] as const).map(([label, value]) => <div key={label} className="rounded-2xl border border-black/10 bg-white p-5"><p className="text-xs font-bold uppercase tracking-wider text-black/45">{label}</p><p className="mt-3 font-display text-3xl font-semibold">{value}</p></div>)}
    </div>
    <div className="mb-5 flex flex-col gap-3 sm:flex-row">
      <label className="flex h-12 flex-1 items-center gap-3 rounded-xl border border-black/10 bg-white px-4"><Search className="h-4 w-4 text-black/35"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Pesquisar referência ou motivo da falha" className="min-w-0 flex-1 bg-transparent text-sm outline-none"/></label>
      <select value={filter} onChange={event => setFilter(event.target.value)} className="h-12 rounded-xl border border-black/10 bg-white px-4 text-sm font-semibold"><option>Todas</option><option value="attempted">Tentativa</option><option value="pending">Pendente</option><option value="completed">Concluído</option><option value="failed">Falhado</option></select>
    </div>
    <div className="overflow-x-auto rounded-2xl border border-black/10 bg-white"><table className="w-full min-w-[820px] text-left"><thead><tr className="border-b border-black/10 text-[10px] font-bold uppercase tracking-wider text-black/40"><th className="p-4">Data</th><th className="p-4">Referência</th><th className="p-4">Método</th><th className="p-4">Valor</th><th className="p-4">Estado</th><th className="p-4">Motivo / código</th></tr></thead><tbody>
      {visible.map(item => <tr key={item.id} className="border-b border-black/5 last:border-0 align-top"><td className="p-4 text-xs text-black/55">{new Date(item.created_at).toLocaleString("pt-MZ")}</td><td className="p-4 text-xs font-bold">{item.order_reference || "Sem encomenda"}</td><td className="p-4 text-xs font-semibold">{item.payment_method === "emola" ? "e-Mola" : "M-Pesa"}</td><td className="p-4 text-sm font-semibold">{Number(item.amount).toLocaleString("pt-MZ", { minimumFractionDigits: 2 })} MZN</td><td className="p-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${item.status === "completed" ? "bg-[#e3f3e8] text-[#287448]" : item.status === "failed" ? "bg-[#fff0ed] text-[#a13c27]" : "bg-[#fff4e8] text-[#986020]"}`}>{labels[item.status]}</span></td><td className="max-w-[280px] p-4 text-xs"><p>{item.failure_reason || (item.status === "completed" ? "Pagamento confirmado" : "Sem motivo de falha registado")}</p>{item.provider_code && <p className="mt-1 font-mono text-[10px] text-black/40">Código: {item.provider_code}</p>}</td></tr>)}
      {visible.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-sm text-black/45">Ainda não existem tentativas para este filtro.</td></tr>}
    </tbody></table></div>
  </>;
}
