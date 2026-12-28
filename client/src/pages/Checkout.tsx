import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Lock, MapPin, Phone, ShieldCheck, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";

type CartProduct = { id: string; name: string; category: string; price: number; image: string };

type LocationOption = { name: string; postalCode: string };

const locations: Record<string, LocationOption[]> = {
  "Maputo Cidade": [{ name: "Maputo", postalCode: "1100" }],
  "Maputo Província": [{ name: "Matola", postalCode: "1200" }, { name: "Marracuene", postalCode: "1118" }],
  Gaza: [{ name: "Xai-Xai", postalCode: "1200" }, { name: "Chókwè", postalCode: "1300" }],
  Inhambane: [{ name: "Inhambane", postalCode: "1300" }, { name: "Maxixe", postalCode: "1301" }],
  Sofala: [{ name: "Beira", postalCode: "2200" }],
  Manica: [{ name: "Chimoio", postalCode: "2100" }],
  Tete: [{ name: "Tete", postalCode: "2300" }],
  Zambézia: [{ name: "Quelimane", postalCode: "2400" }],
  Nampula: [{ name: "Nampula", postalCode: "3100" }],
  "Cabo Delgado": [{ name: "Pemba", postalCode: "3200" }],
  Niassa: [{ name: "Lichinga", postalCode: "3300" }],
};

const provinces = Object.keys(locations);
const formatPrice = (value: number) => `${value.toFixed(2).replace(".", ",")} MZN`;

export default function Checkout() {
  const [cart, setCart] = useState<CartProduct[]>([]);
  const [province, setProvince] = useState("Maputo Cidade");
  const [city, setCity] = useState("Maputo");
  const [postalCode, setPostalCode] = useState("1100");
  const [method, setMethod] = useState<"mpesa" | "emola">("mpesa");
  const [paymentStarted, setPaymentStarted] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [paymentSuccess, setPaymentSuccess] = useState("");
  const [paymentReference, setPaymentReference] = useState<string | null>(null);
  const mutation = trpc.checkout.createPayment.useMutation();
  const paymentStatusQuery = trpc.checkout.paymentStatus.useQuery(
    { reference: paymentReference ?? "pending" },
    { enabled: Boolean(paymentReference), refetchInterval: 3000 },
  );

  useEffect(() => {
    const status = paymentStatusQuery.data?.status;
    if (!status) return;
    if (status === "completed") {
      setPaymentSuccess("Pagamento confirmado. A sua encomenda pode levar entre 3 e 15 dias a chegar ao destino. Durante este período, a nossa equipa entrará em contacto consigo através do WhatsApp ou do email fornecido.");
      setPaymentReference(null);
    } else if (status === "failed" || status === "cancelled") {
      setPaymentError("O pagamento não foi concluído. Pode tentar novamente ou escolher outro método.");
      setPaymentReference(null);
    }
  }, [paymentStatusQuery.data]);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("vendora_cart");
      setCart(saved ? JSON.parse(saved) : []);
    } catch {
      setCart([]);
    }
  }, []);

  const total = useMemo(() => cart.reduce((sum, product) => sum + product.price, 0), [cart]);
  const availableCities = locations[province] ?? [];

  function changeProvince(value: string) {
    setProvince(value);
    const firstCity = locations[value][0];
    setCity(firstCity.name);
    setPostalCode(firstCity.postalCode);
  }

  function changeCity(value: string) {
    const selected = availableCities.find((location) => location.name === value);
    setCity(value);
    setPostalCode(selected?.postalCode ?? "");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPaymentError("");
    setPaymentSuccess("");
    setPaymentStarted(true);
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const whatsapp = String(form.get("whatsapp") ?? "").trim();
    const bairro = String(form.get("bairro") ?? "").trim();

    try {
      const response = await mutation.mutateAsync({
        amount: Number(total.toFixed(2)),
        name,
        phone,
        email: email || undefined,
        whatsapp,
        method,
        province,
        city,
        bairro,
        postalCode,
        items: cart.map((product) => ({ id: product.id, name: product.name, price: product.price })),
      });
      setPaymentReference(response.reference ?? null);
      setPaymentSuccess(`Pedido de débito directo enviado para ${method === "mpesa" ? "M-Pesa" : "e-Mola"}. Receberá um pedido USSD no telemóvel para confirmar com o PIN; estamos a aguardar a confirmação.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Não foi possível iniciar o pagamento sandbox.";
      setPaymentError(/saldo insuficiente/i.test(message) ? (method === "mpesa" ? "Saldo insuficiente na sua conta M-Pesa." : "Saldo insuficiente na sua conta e-Mola.") : message);
    } finally {
      setPaymentStarted(false);
    }
  }

  if (cart.length === 0) {
    return <div className="flex min-h-screen items-center justify-center bg-[#f8f6f1] px-5 text-center"><div><Sparkles className="mx-auto mb-5 h-8 w-8 text-[#e95735]" /><h1 className="font-display text-4xl font-medium tracking-tight">O seu saco está vazio.</h1><p className="mt-3 text-black/50">Escolha os seus essenciais de beleza antes de avançar.</p><a href="/" className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#191917] px-6 py-4 text-sm font-bold text-white">Voltar à loja <ArrowRight className="h-4 w-4" /></a></div></div>;
  }

  return <div className="min-h-screen bg-[#f8f6f1] text-[#191917]"><header className="border-b border-black/10 bg-[#f8f6f1]/90 px-5 py-5 backdrop-blur sm:px-8"><div className="mx-auto flex max-w-[1200px] items-center justify-between"><a href="/" className="font-display text-2xl font-bold tracking-[-0.08em]">vend<span className="text-[#e95735]">o</span>ra<span className="text-[#e95735]">.</span></a><div className="flex items-center gap-2 text-xs font-bold text-black/45"><Lock className="h-3.5 w-3.5" /> Checkout seguro</div></div></header><main className="mx-auto grid max-w-[1200px] gap-10 px-5 py-10 sm:px-8 lg:grid-cols-[1fr_380px] lg:gap-16 lg:py-16"><section><a href="/" className="mb-10 inline-flex items-center gap-2 text-xs font-bold text-black/45 transition hover:text-[#e95735]"><ArrowLeft className="h-4 w-4" /> Voltar à loja</a><div className="mb-8"><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Último passo</p><h1 className="font-display text-5xl font-medium tracking-[-0.07em]">Onde entregamos?</h1><p className="mt-4 max-w-[470px] leading-7 text-black/55">Preencha os seus dados. Depois enviaremos um pedido de cobrança para o seu telemóvel.</p></div><form onSubmit={handleSubmit} className="space-y-8"><div className="rounded-3xl border border-black/10 bg-white p-5 sm:p-7"><div className="mb-6 flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f5d9d1] text-[#e95735]"><MapPin className="h-4 w-4" /></div><div><h2 className="font-display text-xl font-semibold">Entrega em Moçambique</h2><p className="text-xs text-black/45">Indicaremos o código postal automaticamente.</p></div></div><div className="grid gap-5 sm:grid-cols-2"><Field label="Nome completo" name="name" placeholder="Ex.: Amélia José" required /><Field label="WhatsApp" name="whatsapp" placeholder="+258 84 000 0000" type="tel" required /><Field label="Email (opcional)" name="email" placeholder="nome@email.com" type="email" /><label className="flex flex-col gap-2 text-xs font-bold"><span>Província</span><select value={province} onChange={(event) => changeProvince(event.target.value)} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-3 text-sm font-normal outline-none focus:border-[#e95735]">{provinces.map((item) => <option key={item}>{item}</option>)}</select></label><label className="flex flex-col gap-2 text-xs font-bold"><span>Cidade</span><select value={city} onChange={(event) => changeCity(event.target.value)} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-3 text-sm font-normal outline-none focus:border-[#e95735]">{availableCities.map((item) => <option key={item.name}>{item.name}</option>)}</select></label><Field label="Bairro" name="bairro" placeholder="Ex.: Sommerschield" required /><label className="flex flex-col gap-2 text-xs font-bold"><span>Código postal <span className="font-normal text-[#e95735]">automático</span></span><input value={postalCode} readOnly className="h-12 rounded-xl border border-[#e95735]/35 bg-[#fff8f1] px-3 text-sm font-semibold text-[#e95735] outline-none" /></label></div></div><div className="rounded-3xl border border-black/10 bg-[#e9e3d8] p-5 sm:p-7"><div className="mb-5 flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#3d9463]" /><div><h2 className="font-display text-lg font-semibold">Escolha o pagamento</h2><p className="mt-2 text-sm leading-6 text-black/55">Receberá um pedido de confirmação no telemóvel. Não guardamos dados de cartão no site.</p></div></div><div className="grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => setMethod("mpesa")} className={`rounded-2xl border p-4 text-left transition ${method === "mpesa" ? "border-[#e95735] bg-[#fff8f5] ring-2 ring-[#e95735]/25" : "border-black/10 bg-white/50"}`} aria-pressed={method === "mpesa"}><p className="text-sm font-bold">M-Pesa</p><p className="mt-1 text-xs text-black/50">Vodacom · 84/85</p></button><button type="button" onClick={() => setMethod("emola")} className={`rounded-2xl border p-4 text-left transition ${method === "emola" ? "border-[#e95735] bg-[#fff8f5] ring-2 ring-[#e95735]/25" : "border-black/10 bg-white/50"}`} aria-pressed={method === "emola"}><p className="text-sm font-bold">e-Mola</p><p className="mt-1 text-xs text-black/50">Movitel · 86/87/88</p></button></div><div className="mt-5 rounded-2xl border border-[#e95735]/25 bg-white/70 p-4"><label className="flex flex-col gap-2 text-xs font-bold"><span>Número para cobrança</span><input required name="phone" type="tel" placeholder="+258 84 000 0000" className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-3 text-sm font-normal outline-none transition placeholder:text-black/30 focus:border-[#e95735]" /><span className="font-normal text-black/45">Será enviado um pedido USSD para este número.</span></label></div></div>{paymentError && <div className="rounded-2xl border border-[#e95735]/30 bg-[#fff2ee] px-4 py-3 text-sm leading-6 text-[#a13c27]">{paymentError}</div>}{paymentSuccess && <div className="flex items-start gap-3 rounded-2xl border border-[#3d9463]/30 bg-[#e8f6ed] px-4 py-3 text-sm leading-6 text-[#2d754b]"><Check className="mt-1 h-4 w-4 shrink-0" />{paymentSuccess}</div>}<button type="submit" disabled={paymentStarted || mutation.isPending} className="flex h-14 w-full items-center justify-center gap-3 rounded-full bg-[#e95735] text-sm font-bold text-white transition hover:bg-[#ca4328] disabled:cursor-wait disabled:opacity-60">{paymentStarted || mutation.isPending ? "A enviar pedido…" : <>Pagar com {method === "mpesa" ? "M-Pesa" : "e-Mola"} <ArrowRight className="h-4 w-4" /></>}</button></form></section><aside className="h-fit rounded-3xl bg-[#191917] p-6 text-white lg:sticky lg:top-8"><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Resumo</p><h2 className="mt-2 font-display text-2xl font-semibold">Os seus produtos</h2><div className="my-6 space-y-4">{cart.map((product, index) => <div key={`${product.id}-${index}`} className="flex items-center gap-3"><img src={product.image} alt="" className="h-14 w-14 rounded-xl object-cover" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{product.name}</p><p className="mt-1 text-xs text-white/45">{product.category}</p></div><span className="text-sm font-semibold">{formatPrice(product.price)}</span></div>)}</div><div className="border-t border-white/10 pt-5"><div className="flex items-center justify-between"><span className="text-sm text-white/55">Total</span><span className="font-display text-2xl font-semibold">{formatPrice(total)}</span></div><div className="mt-5 flex items-center gap-2 text-xs text-white/45"><Phone className="h-3.5 w-3.5" /> Entrega combinada por telefone/WhatsApp</div></div></aside></main></div>;
}

function Field({ label, name, placeholder, type = "text", required = false }: { label: string; name: string; placeholder: string; type?: string; required?: boolean }) {
  return <label className="flex flex-col gap-2 text-xs font-bold"><span>{label}{required && <span className="ml-1 text-[#e95735]">*</span>}</span><input required={required} name={name} type={type} placeholder={placeholder} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-3 text-sm font-normal outline-none transition placeholder:text-black/30 focus:border-[#e95735]" /></label>;
}
