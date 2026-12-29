import { useEffect, useMemo, useState } from "react";
import DemoPurchaseToast from "@/components/DemoPurchaseToast";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabaseAuth";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Heart,
  Menu,
  Play,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  oldPrice?: number;
  image: string;
  tag: string;
  tone: string;
};

const defaultProducts: Product[] = [
  { id: "a1000000-0000-4000-8000-000000000001", name: "Óleo Cresce & Brilha", category: "Haircare", price: 24.9, oldPrice: 29.9, image: "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?w=900&q=85", tag: "Mais vendido", tone: "bg-[#ead7cc]" },
  { id: "a1000000-0000-4000-8000-000000000002", name: "Creme Firmeza 02", category: "Skincare", price: 32, image: "https://images.unsplash.com/photo-1601049541289-9b1b7bbbfe19?w=900&q=85", tag: "Novo", tone: "bg-[#eadfd4]" },
  { id: "a1000000-0000-4000-8000-000000000003", name: "Óleo Barba Forte", category: "Barbear", price: 19.9, image: "https://images.unsplash.com/photo-1621605815971-fbc98d665033?w=900&q=85", tag: "Novo", tone: "bg-[#ded7cb]" },
  { id: "a1000000-0000-4000-8000-000000000004", name: "Bálsamo Lábios Glow", category: "Lábios", price: 14.5, image: "https://images.unsplash.com/photo-1586495777744-4413f21062fa?w=900&q=85", tag: "Edição limitada", tone: "bg-[#ead3d0]" },
];

type ManagedProduct = { id: string; name: string; type: string; price: string; status: "Publicado" | "Rascunho"; tag: string; image: string };
type ManagedMedia = { id: string; type: "image" | "video"; url: string; name: string };
type ManagedSettings = { featuredProductId?: string };

function loadStoreProducts(): Product[] {
  try {
    const saved = localStorage.getItem("vendora_admin_products");
    if (!saved) return defaultProducts;
    const managed = JSON.parse(saved) as ManagedProduct[];
    return managed.filter((product) => product.status === "Publicado").map((product, index) => ({
      id: product.id || String(index + 1),
      name: product.name,
      category: product.type,
      price: Number(product.price.replace(/[^0-9,.-]/g, "").replace(",", ".")) || 0,
      image: product.image,
      tag: product.tag,
      tone: index % 2 === 0 ? "bg-[#ead7cc]" : "bg-[#eadfd4]",
    }));
  } catch {
    return defaultProducts;
  }
}

function loadStoreMedia(): ManagedMedia[] {
  try {
    return JSON.parse(localStorage.getItem("vendora_admin_media") ?? "[]") as ManagedMedia[];
  } catch {
    return [];
  }
}

function loadStoreSettings(): ManagedSettings {
  try {
    return JSON.parse(localStorage.getItem("vendora_admin_settings") ?? "{}") as ManagedSettings;
  } catch {
    return {};
  }
}

const formatPrice = (value: number) => `${value.toFixed(2).replace(".", ",")} MZN`;

export default function Home() {
  const [products, setProducts] = useState<Product[]>(loadStoreProducts);
  const [managedMedia] = useState<ManagedMedia[]>(loadStoreMedia);
  const [managedSettings] = useState<ManagedSettings>(loadStoreSettings);

  useEffect(() => {
    let active = true;
    async function loadPublishedProducts() {
      try {
        const response = await fetch(
          `${SUPABASE_URL}/rest/v1/products?select=id,name,category,price,compare_at_price,image_url,tag,is_published,sort_order&is_published=eq.true&order=sort_order.asc`,
          { headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` } },
        );
        if (!response.ok) throw new Error(`HTTP_${response.status}`);
        const rows = await response.json() as Array<{
          id: string; name: string; category: string; price: number | string;
          compare_at_price: number | string | null; image_url: string | null; tag: string | null;
        }>;
        if (!active || !rows.length) return;
        setProducts(rows.map((product, index) => ({
          id: product.id,
          name: product.name,
          category: product.category,
          price: Number(product.price),
          oldPrice: product.compare_at_price == null ? undefined : Number(product.compare_at_price),
          image: product.image_url || "",
          tag: product.tag || "Novo",
          tone: index % 2 === 0 ? "bg-[#ead7cc]" : "bg-[#eadfd4]",
        })));
      } catch (error) {
        console.warn("[Store] Não foi possível actualizar o catálogo.", error);
      }
    }
    void loadPublishedProducts();
    return () => { active = false; };
  }, []);
  const [activeCategory, setActiveCategory] = useState("Tudo");
  const [cart, setCart] = useState<Product[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  const filteredProducts = useMemo(
    () => activeCategory === "Tudo" ? products : products.filter((product) => product.category === activeCategory),
    [activeCategory],
  );
  const total = cart.reduce((sum, item) => sum + item.price, 0);
  const featuredProduct = products.find((product) => product.id === managedSettings.featuredProductId);

  function addToCart(product: Product) {
    setCart((current) => {
      const next = [...current, product];
      sessionStorage.setItem("vendora_cart", JSON.stringify(next));
      return next;
    });
    setCartOpen(true);
  }

  function buyNow(product: Product) {
    sessionStorage.setItem("vendora_cart", JSON.stringify([product]));
    window.location.href = "/checkout";
  }

  return (
    <div className="min-h-screen bg-[#f8f6f1] text-[#181816] selection:bg-[#e95735] selection:text-white">
      <div className="flex items-center justify-center bg-[#e95735] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-white">
        <Sparkles className="mr-2 h-3.5 w-3.5" /> Envio grátis em compras superiores a 60 MZN <ArrowRight className="ml-2 h-3.5 w-3.5" />
      </div>

      <header className="sticky top-0 z-30 border-b border-[#181816]/10 bg-[#f8f6f1]/92 backdrop-blur-xl">
        <div className="mx-auto flex h-[76px] max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:px-14">
          <a href="#top" className="group flex items-center gap-2 font-display text-[26px] font-bold tracking-[-0.08em]">
            vend<span className="relative">o<span className="absolute -right-[1px] top-[4px] h-1.5 w-1.5 rounded-full bg-[#e95735]" /></span>ra
          </a>
          <nav className="hidden items-center gap-8 text-sm font-semibold md:flex">
            <a href="#novidades" className="transition-colors hover:text-[#e95735]">Novidades</a>
            <a href="#catalogo" className="transition-colors hover:text-[#e95735]">Catálogo</a>
            <a href="#historia" className="transition-colors hover:text-[#e95735]">A nossa curadoria</a>
            <a href="/rastrear" className="transition-colors hover:text-[#e95735]">Rastrear encomenda</a>
            <a href="/admin" className="rounded-full border border-black/15 px-4 py-2 text-xs transition-colors hover:border-[#e95735] hover:text-[#e95735]">Admin</a>
          </nav>
          <div className="flex items-center gap-1">
            <button aria-label="Pesquisar" className="rounded-full p-3 transition hover:bg-black/5"><Search className="h-5 w-5" /></button>
            <button aria-label="Favoritos" className="hidden rounded-full p-3 transition hover:bg-black/5 sm:block"><Heart className="h-5 w-5" /></button>
            <button aria-label="Abrir carrinho" onClick={() => setCartOpen(true)} className="relative rounded-full p-3 transition hover:bg-black/5">
              <ShoppingBag className="h-5 w-5" />
              {cart.length > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e95735] px-1 text-[9px] font-bold text-white">{cart.length}</span>}
            </button>
            <button aria-label="Menu" onClick={() => setMobileMenu(!mobileMenu)} className="rounded-full p-3 md:hidden"><Menu className="h-5 w-5" /></button>
          </div>
        </div>
        {mobileMenu && <div className="border-t border-black/10 px-5 py-5 md:hidden"><div className="flex flex-col gap-4 text-sm font-semibold"><a href="#novidades" onClick={() => setMobileMenu(false)}>Novidades</a><a href="#catalogo" onClick={() => setMobileMenu(false)}>Catálogo</a><a href="#historia" onClick={() => setMobileMenu(false)}>A nossa curadoria</a><a href="/rastrear" onClick={() => setMobileMenu(false)}>Rastrear encomenda</a></div></div>}
      </header>

      <main id="top">
        <section className="mx-auto grid max-w-[1440px] gap-8 px-5 pb-20 pt-10 sm:px-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-16 lg:px-14 lg:pb-28 lg:pt-16">
          <div className="flex flex-col justify-center">
            <p className="mb-6 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.22em] text-[#e95735]"><span className="h-2 w-2 rounded-full bg-[#e95735]" /> Ritual, resultado, presença</p>
            <h1 className="max-w-[650px] font-display text-[clamp(3.5rem,7vw,7.5rem)] font-medium leading-[0.88] tracking-[-0.09em]">A beleza começa no <em className="font-serif font-normal">ritual.</em></h1>
            <p className="mt-8 max-w-[410px] text-[17px] leading-7 text-black/60">Fórmulas de cuidado para cabelo, pele, barba e lábios. Criadas para transformar pequenos gestos em resultados visíveis.</p>
            <div className="mt-10 flex flex-wrap items-center gap-4"><a href="#catalogo" className="inline-flex items-center gap-3 rounded-full bg-[#181816] px-6 py-4 text-sm font-bold text-white transition hover:-translate-y-0.5 hover:bg-[#e95735]">Explorar a coleção <ArrowRight className="h-4 w-4" /></a><a href="#historia" className="text-sm font-bold underline decoration-black/20 underline-offset-8 transition hover:decoration-[#e95735]">Conhecer a Vendora</a></div>
            <div className="mt-16 flex items-center gap-4 text-xs font-semibold uppercase tracking-[0.15em] text-black/45"><div className="flex -space-x-2"><span className="h-8 w-8 rounded-full border-2 border-[#f8f6f1] bg-[#d3a88c]" /><span className="h-8 w-8 rounded-full border-2 border-[#f8f6f1] bg-[#9caf9a]" /><span className="h-8 w-8 rounded-full border-2 border-[#f8f6f1] bg-[#c8b9cc]" /></div> Cuidados seleccionados para o seu ritual</div>
          </div>
          <div className="relative min-h-[470px] overflow-hidden rounded-[2rem] bg-[#d8d0c1] lg:min-h-[650px]">
            {managedMedia[0]?.type === "video" ? <video src={managedMedia[0].url} autoPlay loop playsInline controls className="h-full w-full object-cover" /> : <img src={managedMedia[0]?.url || "https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=1200&q=85"} alt={managedMedia[0]?.name || "Campanha de beleza Vendora"} className="h-full w-full object-cover object-center transition duration-700 hover:scale-[1.03]" />}
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between text-white"><div><p className="text-xs font-bold uppercase tracking-[0.2em]">Ritual 01</p><p className="mt-1 font-display text-2xl font-semibold tracking-tight">Cabelo com vida</p></div><span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-black backdrop-blur"><ArrowRight className="h-5 w-5 -rotate-45" /></span></div>
          </div>
        </section>

        {featuredProduct && <section className="border-b border-black/10 bg-[#fff8f5] px-5 py-5 sm:px-8 lg:px-14"><div className="mx-auto flex max-w-[1440px] flex-col items-center justify-between gap-4 rounded-2xl border border-[#e95735]/20 bg-white px-5 py-5 sm:flex-row sm:px-7"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#e95735]">Da campanha</p><p className="mt-1 text-sm font-bold">{featuredProduct.name} · {formatPrice(featuredProduct.price)}</p></div><button onClick={() => buyNow(featuredProduct)} className="inline-flex items-center gap-2 rounded-full bg-[#e95735] px-5 py-3 text-xs font-bold text-white transition hover:bg-[#ca4328]">Comprar agora <ArrowRight className="h-4 w-4" /></button></div></section>}

        <section id="novidades" className="border-y border-black/10 bg-[#e9e3d8]">
          <div className="mx-auto grid max-w-[1440px] lg:grid-cols-[0.8fr_1.2fr]"><div className="flex flex-col justify-between border-b border-black/10 p-5 sm:p-8 lg:border-b-0 lg:border-r lg:p-14"><div><p className="mb-8 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Em destaque</p><h2 className="max-w-[420px] font-display text-5xl font-medium leading-[0.92] tracking-[-0.07em] sm:text-6xl">O cuidado faz a diferença.</h2><p className="mt-6 max-w-[330px] leading-7 text-black/55">Descubra os essenciais de skincare e haircare para a sua rotina, com textura, intenção e activos que fazem sentido.</p></div><a href="#catalogo" className="mt-12 inline-flex items-center gap-3 text-sm font-bold">Ver todos os destaques <ArrowRight className="h-4 w-4" /></a></div><div className="grid grid-cols-2 gap-px bg-black/10 sm:grid-cols-2">{products.slice(0, 2).map((product) => <ProductCard key={product.id} product={product} onAdd={addToCart} onBuy={buyNow} />)}</div></div>
        </section>

        <section id="catalogo" className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-14 lg:py-28">
          <div className="mb-10 flex flex-col justify-between gap-6 sm:flex-row sm:items-end"><div><p className="mb-4 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">A colecção</p><h2 className="font-display text-5xl font-medium tracking-[-0.07em] sm:text-6xl">Escolher bem.</h2></div><div className="flex flex-wrap gap-2">{["Tudo", "Skincare", "Haircare", "Barbear", "Lábios"].map((category) => <button key={category} onClick={() => setActiveCategory(category)} className={`rounded-full border px-4 py-2 text-xs font-bold transition ${activeCategory === category ? "border-[#181816] bg-[#181816] text-white" : "border-black/15 hover:border-black/40"}`}>{category}</button>)}</div></div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-5">{filteredProducts.map((product) => <ProductCard key={product.id} product={product} onAdd={addToCart} onBuy={buyNow} />)}</div>
        </section>

        {managedMedia.length > 1 && <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-14"><div className="mb-8 flex items-end justify-between"><div><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Apresentações e novidades</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em]">Mais para descobrir.</h2></div><span className="text-xs font-bold text-black/40">Conteúdo publicado pela equipa</span></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{managedMedia.slice(1, 4).map((item) => <div key={item.id} className="aspect-[1.25] overflow-hidden rounded-3xl bg-[#e9e3d8]">{item.type === "video" ? <video src={item.url} autoPlay loop playsInline controls className="h-full w-full object-cover" /> : <img src={item.url} alt={item.name} className="h-full w-full object-cover" />}</div>)}</div></section>}

        <section id="historia" className="bg-[#181816] text-white"><div className="mx-auto grid max-w-[1440px] gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1fr_1fr] lg:gap-24 lg:px-14 lg:py-28"><div><p className="mb-8 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Por trás do ritual</p><h2 className="max-w-[650px] font-display text-5xl font-medium leading-[0.92] tracking-[-0.07em] sm:text-7xl">Mais cuidado.<br /><em className="font-serif font-normal text-[#e95735]">Mais confiança.</em></h2></div><div className="flex flex-col justify-end"><p className="max-w-[430px] text-lg leading-8 text-white/60">A Vendora nasceu para tornar mais simples cuidar de si. Reunimos fórmulas eficazes, texturas sensoriais e rituais que cabem na vida real.</p><a href="#catalogo" className="mt-10 flex w-fit items-center gap-3 text-sm font-bold text-white underline decoration-white/30 underline-offset-8">Ver os nossos rituais <ArrowRight className="h-4 w-4" /></a></div></div></section>

      </main>

      <DemoPurchaseToast />
      <footer className="border-t border-black/10 px-5 py-8 sm:px-8 lg:px-14"><div className="mx-auto flex max-w-[1440px] flex-col justify-between gap-5 text-xs font-semibold text-black/50 sm:flex-row sm:items-center"><span className="font-display text-lg font-bold tracking-[-0.08em] text-[#181816]">vendora.</span><span>© 2026 Vendora. Feito para cuidar melhor.</span><div className="flex gap-5"><a href="#top" className="hover:text-black">Instagram</a><a href="/rastrear" className="hover:text-black">Rastrear encomenda</a><a href="#top" className="hover:text-black">Contactos</a></div></div></footer>

      {cartOpen && <div className="fixed inset-0 z-50"><button aria-label="Fechar carrinho" onClick={() => setCartOpen(false)} className="absolute inset-0 bg-black/35 backdrop-blur-sm" /><aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-[#f8f6f1] p-6 shadow-2xl sm:p-8"><div className="flex items-center justify-between border-b border-black/10 pb-6"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">O seu saco</p><h2 className="mt-2 font-display text-3xl font-medium tracking-tight">Carrinho <span className="text-black/35">({cart.length})</span></h2></div><button onClick={() => setCartOpen(false)} aria-label="Fechar" className="rounded-full p-2 hover:bg-black/5"><X /></button></div><div className="flex-1 overflow-y-auto py-6">{cart.length === 0 ? <div className="flex h-full flex-col items-center justify-center text-center"><ShoppingBag className="mb-4 h-10 w-10 text-black/20" /><p className="font-display text-xl">Ainda está vazio.</p><p className="mt-2 text-sm text-black/50">As suas escolhas aparecem aqui.</p></div> : <div className="space-y-4">{cart.map((item, index) => <div key={`${item.id}-${index}`} className="flex gap-4"><img src={item.image} alt={item.name} className="h-20 w-20 rounded-xl object-cover" /><div className="flex-1"><p className="text-sm font-bold">{item.name}</p><p className="mt-1 text-xs text-black/45">{item.category}</p><p className="mt-3 text-sm font-semibold">{formatPrice(item.price)}</p></div><button onClick={() => setCart((current) => current.filter((_, cartIndex) => cartIndex !== index))} className="self-start text-xs text-black/40 hover:text-[#e95735]">Remover</button></div>)}</div>}</div><div className="border-t border-black/10 pt-5"><div className="mb-5 flex items-center justify-between"><span className="text-sm text-black/55">Subtotal</span><span className="font-display text-2xl font-semibold">{formatPrice(total)}</span></div><Button disabled={cart.length === 0} onClick={() => { sessionStorage.setItem("vendora_cart", JSON.stringify(cart)); window.location.href = "/checkout"; }} className="h-14 w-full rounded-full bg-[#e95735] text-sm font-bold hover:bg-[#cf4528]">Continuar para checkout <ArrowRight className="ml-2 h-4 w-4" /></Button><p className="mt-4 text-center text-[11px] text-black/40">Checkout seguro · Entrega em Moçambique</p></div></aside></div>}
    </div>
  );
}

function ProductCard({ product, onAdd, onBuy }: { product: Product; onAdd: (product: Product) => void; onBuy: (product: Product) => void }) {
  return <article className="group flex flex-col"><div className={`relative aspect-[0.82] overflow-hidden rounded-2xl ${product.tone}`}><img src={product.image} alt={product.name} className="h-full w-full object-cover mix-blend-multiply transition duration-500 group-hover:scale-[1.04]" /><span className="absolute left-3 top-3 rounded-full bg-[#f8f6f1] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider">{product.tag}</span><button onClick={() => onAdd(product)} aria-label={`Adicionar ${product.name}`} className="absolute bottom-3 right-3 flex h-10 w-10 translate-y-2 items-center justify-center rounded-full bg-[#e95735] text-white opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100"><Plus className="h-5 w-5" /></button></div><div className="flex flex-1 flex-col pt-4"><div className="flex items-start justify-between gap-3"><div><p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#e95735]">{product.category}</p><h3 className="text-sm font-bold sm:text-base">{product.name}</h3></div><div className="shrink-0 text-right text-sm font-semibold"><span>{formatPrice(product.price)}</span>{product.oldPrice && <span className="ml-1 block text-xs font-normal text-black/35 line-through">{formatPrice(product.oldPrice)}</span>}</div></div><button onClick={() => onBuy(product)} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#191917] px-4 text-xs font-bold transition hover:border-[#e95735] hover:bg-[#e95735] hover:text-white">Comprar agora <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></button></div></article>;
}
