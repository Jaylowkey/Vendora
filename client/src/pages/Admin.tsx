import { useEffect, useRef, useState } from "react";
import PaymentAttemptManager from "@/components/admin/PaymentAttemptManager";
import { useAuth } from "@/_core/hooks/useAuth";
import { SUPABASE_ADMIN_TOKEN_KEY, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabaseAuth";
import {
  BarChart3,
  Check,
  CreditCard,
  ChevronRight,
  ImagePlus,
  LayoutDashboard,
  Menu,
  Package,
  Pencil,
  Plus,
  Save,
  Search,
  Settings2,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";

type Product = {
  id: string;
  name: string;
  type: string;
  price: string;
  status: "Publicado" | "Rascunho";
  tag: string;
  image: string;
};

type MediaItem = {
  id: string;
  type: "image" | "video";
  url: string;
  name: string;
};

type Order = {
  id: string;
  customer: string;
  location: string;
  total: string;
  method: "M-Pesa" | "e-Mola";
  status: "Novo" | "Pago" | "Em preparação";
  paid?: boolean;
  customerKey?: string;
};

type PaymentAttempt = {
  id: string; order_reference: string | null; payment_method: "mpesa" | "emola";
  amount: number | string; status: "attempted" | "pending" | "completed" | "failed";
  provider_code: string | null; failure_reason: string | null; created_at: string;
};

type StoreSettings = {
  storeName: string;
  whatsapp: string;
  email: string;
  currency: string;
  featuredProductId: string;
};

const defaultProducts: Product[] = [];

const navItems = [["Visão geral", LayoutDashboard], ["Produtos", Package], ["Conteúdo visual", ImagePlus], ["Encomendas", ShoppingBag], ["Pagamentos", CreditCard], ["Clientes", Users], ["Definições", Settings2]] as const;

const defaultOrders: Order[] = [];

const defaultSettings: StoreSettings = { storeName: "", whatsapp: "", email: "", currency: "MZN", featuredProductId: "" };

function readStorage<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) as T : fallback;
  } catch {
    return fallback;
  }
}

function persistStorage(key: string, value: unknown) {
  const serialized = JSON.stringify(value);
  try {
    localStorage.setItem(key, serialized);
    return true;
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== "QuotaExceededError") {
      console.warn(`Não foi possível guardar ${key} no armazenamento local.`, error);
      return false;
    }

    // Media pesada é a causa mais comum. Libertá-la permite guardar o catálogo
    // e evita que o ErrorBoundary desmonte todo o painel.
    if (key !== "vendora_admin_media") {
      try {
        localStorage.removeItem("vendora_admin_media");
        localStorage.setItem(key, serialized);
        return true;
      } catch {
        // Continua com uma versão compacta abaixo.
      }
    }

    if (key === "vendora_admin_products" && Array.isArray(value)) {
      const compactProducts = value.map((product) => ({
        ...product,
        image: typeof product.image === "string" && product.image.startsWith("data:") ? "" : product.image,
      }));
      try {
        localStorage.setItem(key, JSON.stringify(compactProducts));
        console.warn("O catálogo foi guardado sem imagens locais devido à quota do navegador.");
        return true;
      } catch {
        return false;
      }
    }

    console.warn("A quota do navegador foi atingida; esta alteração fica apenas nesta sessão.");
    return false;
  }
}

async function adminSupabaseRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem(SUPABASE_ADMIN_TOKEN_KEY);
  if (!token) throw new Error("Sessão de administração expirada.");
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const body = await response.text();
  const data = body ? JSON.parse(body) : null;
  if (!response.ok) throw new Error(data?.message || data?.details || `HTTP_${response.status}`);
  return data as T;
}

function productToDatabaseRow(product: Product, sortOrder: number) {
  const price = Number(product.price.replace(/[^0-9,.-]/g, "").replace(",", "."));
  const slugBase = product.name.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "produto";
  return {
    id: product.id,
    slug: `${slugBase}-${product.id.slice(0, 8)}`,
    name: product.name,
    description: null,
    category: product.type,
    price,
    compare_at_price: null,
    image_url: product.image || null,
    tag: product.tag || null,
    stock: 100,
    is_published: product.status === "Publicado",
    sort_order: sortOrder,
    updated_at: new Date().toISOString(),
  };
}

function compressImage(file: File, maxSize = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Imagem inválida"));
      image.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/webp", 0.78));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function Admin() {
  const { user, loading, error, refresh, logout } = useAuth({ redirectOnUnauthenticated: true, redirectPath: "/admin/login" });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [active, setActive] = useState("Visão geral");
  const [published, setPublished] = useState(() => readStorage("vendora_admin_published", true));
  const [products, setProducts] = useState<Product[]>(() => readStorage<Product[]>("vendora_admin_products", defaultProducts).filter((product) => !["1", "2", "3", "4"].includes(product.id)));
  const [catalogReady, setCatalogReady] = useState(false);
  const [media, setMedia] = useState<MediaItem[]>(() => readStorage("vendora_admin_media", []));
  const [orders, setOrders] = useState<Order[]>(() => readStorage<Order[]>("vendora_admin_orders", defaultOrders).filter((order) => !["VD-1048", "VD-1047", "VD-1046"].includes(order.id)));
  const [paymentAttempts, setPaymentAttempts] = useState<PaymentAttempt[]>([]);
  const [historicalCustomerCount, setHistoricalCustomerCount] = useState(2407);
  const [settings, setSettings] = useState<StoreSettings>(() => readStorage("vendora_admin_settings", defaultSettings));
  const [settingsReady, setSettingsReady] = useState(false);
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState({ name: "", type: "Skincare", price: "", tag: "Novo", image: "" });
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => { persistStorage("vendora_admin_products", products); }, [products]);
  useEffect(() => { persistStorage("vendora_admin_published", published); }, [published]);
  useEffect(() => { persistStorage("vendora_admin_orders", orders); }, [orders]);
  useEffect(() => { persistStorage("vendora_admin_settings", settings); }, [settings]);
  useEffect(() => { persistStorage("vendora_admin_media", media); }, [media]);

  // Load the authoritative catalogue and import any locally-created products
  // once, so products created before this migration are not discarded.
  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadCatalog() {
      try {
        const rows = await adminSupabaseRequest<Array<{
          id: string; name: string; category: string; price: number | string;
          image_url: string | null; tag: string | null; is_published: boolean;
        }>>("/rest/v1/products?select=id,name,category,price,image_url,tag,is_published,sort_order&order=sort_order.asc");
        const knownIds = new Set(rows.map(row => row.id));
        const localOnly = products.filter(product => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(product.id) && !knownIds.has(product.id));
        if (localOnly.length) {
          await adminSupabaseRequest("/rest/v1/products?on_conflict=id", {
            method: "POST",
            headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
            body: JSON.stringify(localOnly.map(productToDatabaseRow)),
          });
        }
        if (!active) return;
        const remoteProducts: Product[] = rows.map(row => ({
          id: row.id,
          name: row.name,
          type: row.category,
          price: `${Number(row.price).toFixed(2)} MZN`,
          status: row.is_published ? "Publicado" : "Rascunho",
          tag: row.tag || "Novo",
          image: row.image_url || "",
        }));
        const remoteIds = new Set(remoteProducts.map(product => product.id));
        setProducts([...remoteProducts, ...localOnly.filter(product => !remoteIds.has(product.id))]);
      } catch (error) {
        console.error("[Admin] Não foi possível sincronizar o catálogo.", error);
      } finally {
        if (active) setCatalogReady(true);
      }
    }
    void loadCatalog();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadOrders() {
      try {
        const rows = await adminSupabaseRequest<Array<{
          reference: string; customer_name: string; province: string; city: string; bairro: string;
          amount: number | string; payment_method: string; payment_status: string; order_status: string;
          email: string | null; phone: string | null;
        }>>("/rest/v1/orders?select=reference,customer_name,province,city,bairro,amount,payment_method,payment_status,order_status,email,phone&order=created_at.desc");
        if (!active) return;
        setOrders(rows.map(row => ({
          id: row.reference,
          customer: row.customer_name,
          location: [row.bairro, row.city, row.province].filter(Boolean).join(", "),
          total: `${Number(row.amount).toFixed(2)} MZN`,
          method: row.payment_method === "emola" ? "e-Mola" : "M-Pesa",
          status: row.order_status === "preparing" ? "Em preparação" : row.payment_status === "completed" ? "Pago" : "Novo",
          paid: row.payment_status === "completed",
          customerKey: row.email?.trim().toLowerCase() || row.phone?.replace(/\D/g, "") || undefined,
        })));
      } catch (error) {
        console.error("[Admin] Não foi possível carregar as encomendas.", error);
      } finally {
        // Keep the current view usable if the orders endpoint is temporarily unavailable.
      }
    }
    void loadOrders();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadPaymentData() {
      try {
        const [attempts, metrics] = await Promise.all([
          adminSupabaseRequest<PaymentAttempt[]>("/rest/v1/payment_attempts?select=id,order_reference,payment_method,amount,status,provider_code,failure_reason,created_at&order=created_at.desc&limit=500"),
          adminSupabaseRequest<Array<{ metric_value: number }>>("/rest/v1/store_metrics?select=metric_value&metric_key=eq.historical_customer_baseline&limit=1"),
        ]);
        if (!active) return;
        setPaymentAttempts(attempts || []);
        if (metrics[0]?.metric_value != null) setHistoricalCustomerCount(Number(metrics[0].metric_value));
      } catch (error) { console.error("[Admin] Não foi possível carregar pagamentos/clientes.", error); }
    }
    void loadPaymentData();
    const refreshTimer = window.setInterval(() => { void loadPaymentData(); }, 15000);
    return () => { active = false; window.clearInterval(refreshTimer); };
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadSettings() {
      try {
        const rows = await adminSupabaseRequest<Array<{
          store_name: string; whatsapp: string | null; contact_email: string | null;
          currency: string; featured_product_id: string | null;
        }>>("/rest/v1/store_settings?select=store_name,whatsapp,contact_email,currency,featured_product_id&limit=1");
        if (active && rows[0]) setSettings({
          storeName: rows[0].store_name || "",
          whatsapp: rows[0].whatsapp || "",
          email: rows[0].contact_email || "",
          currency: rows[0].currency || "MZN",
          featuredProductId: rows[0].featured_product_id || "",
        });
      } catch (error) {
        console.error("[Admin] Não foi possível carregar as definições.", error);
      } finally {
        if (active) setSettingsReady(true);
      }
    }
    void loadSettings();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user || !settingsReady) return;
    void adminSupabaseRequest("/rest/v1/store_settings?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        id: true,
        store_name: settings.storeName || "Vendora",
        whatsapp: settings.whatsapp || null,
        contact_email: settings.email || null,
        currency: "MZN",
        featured_product_id: settings.featuredProductId || null,
        updated_at: new Date().toISOString(),
      }),
    }).catch(error => console.error("[Admin] Falha ao guardar definições.", error));
  }, [settings, settingsReady, user?.id]);

  // Every catalogue edit is persisted centrally, not only in this browser.
  useEffect(() => {
    if (!user || !catalogReady) return;
    const rows = products.map((product, index) => productToDatabaseRow(product, index));
    if (!rows.length) return;
    void adminSupabaseRequest("/rest/v1/products?on_conflict=id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows),
    }).catch(error => console.error("[Admin] Falha ao guardar catálogo.", error));
  }, [products, catalogReady, user?.id]);

  if (loading) return <div className="flex min-h-screen items-center justify-center bg-[#f5f3ee] text-sm font-semibold text-black/55">A verificar o acesso seguro…</div>;
  if (error && !user) return <div className="flex min-h-screen items-center justify-center bg-[#f5f3ee] px-5 text-center"><div className="w-full max-w-md rounded-3xl border border-black/10 bg-white p-8"><h1 className="font-display text-3xl font-medium">Não foi possível validar a sessão</h1><p className="mt-3 text-sm leading-6 text-black/55">{error.message}</p><button onClick={() => void refresh()} className="mt-6 inline-flex rounded-full bg-[#191917] px-5 py-3 text-sm font-bold text-white">Tentar novamente</button><a href="/admin/login" className="mt-4 block text-xs font-bold text-[#e95735]">Voltar ao login</a></div></div>;
  if (!user || (user.role !== "admin" && user.role !== "superadmin")) return <div className="flex min-h-screen items-center justify-center bg-[#f5f3ee] px-5 text-center"><div><h1 className="font-display text-4xl font-medium">Acesso restrito</h1><p className="mt-3 text-sm text-black/55">Esta área está disponível apenas para administradores autenticados.</p><a href="/admin/login" className="mt-7 inline-flex rounded-full bg-[#191917] px-5 py-3 text-sm font-bold text-white">Entrar como administrador</a></div></div>;

  function selectSection(section: string) {
    setActive(section);
    setSidebarOpen(false);
  }

  function resetProductForm() {
    setProductForm({ name: "", type: "Skincare", price: "", tag: "Novo", image: "" });
    setEditingId(null);
    setShowProductForm(false);
  }

  function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formattedPrice = `${productForm.price.replace(/\s*MZN$/i, "").trim()} MZN`;
    if (!productForm.name.trim() || !productForm.price.trim()) return;
    if (editingId) {
      setProducts((current) => current.map((product) => product.id === editingId ? { ...product, name: productForm.name.trim(), type: productForm.type, price: formattedPrice, tag: productForm.tag, image: productForm.image || product.image } : product));
    } else {
      setProducts((current) => [...current, { id: crypto.randomUUID(), name: productForm.name.trim(), type: productForm.type, price: formattedPrice, status: "Rascunho", tag: productForm.tag, image: productForm.image || "https://images.unsplash.com/photo-1601049541289-9b1b7bbbfe19?w=900&q=85" }]);
    }
    resetProductForm();
  }

  function editProduct(product: Product) {
    setEditingId(product.id);
    setProductForm({ name: product.name, type: product.type, price: product.price.replace(/\s*MZN$/i, ""), tag: product.tag, image: product.image });
    setShowProductForm(true);
    setActive("Produtos");
  }

  function toggleProductStatus(id: string) {
    setProducts((current) => current.map((product) => product.id === id ? { ...product, status: product.status === "Publicado" ? "Rascunho" : "Publicado" } : product));
  }

  function changeOrderStatus(reference: string, status: Order["status"]) {
    const currentOrder = orders.find(order => order.id === reference);
    if (status === "Pago") return; // Payment confirmation is controlled by the signed server webhook.
    if (status === "Em preparação" && !currentOrder?.paid) {
      window.alert("A encomenda só pode entrar em preparação depois da confirmação do pagamento.");
      return;
    }
    setOrders(current => current.map(order => order.id === reference ? { ...order, status } : order));
    const orderStatus = status === "Em preparação" ? "preparing" : "new";
    void adminSupabaseRequest(`/rest/v1/orders?reference=eq.${encodeURIComponent(reference)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ order_status: orderStatus, updated_at: new Date().toISOString() }),
    }).catch(error => console.error("[Admin] Falha ao actualizar encomenda.", error));
  }

  function handleUpload(file?: File) {
    if (!file) return;
    if (file.type.startsWith("video") && file.size > 2_000_000) {
      window.alert("Este vídeo é demasiado grande para o armazenamento local. Use um ficheiro até 2 MB ou ligue um storage de produção.");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    if (file.type.startsWith("image")) {
      compressImage(file).then((url) => setMedia((current) => [...current, { id: crypto.randomUUID(), type: "image", url, name: file.name }])).catch(() => window.alert("Não foi possível processar esta imagem."));
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setMedia((current) => [...current, { id: crypto.randomUUID(), type: file.type.startsWith("video") ? "video" : "image", url: String(reader.result), name: file.name }]);
    reader.readAsDataURL(file);
    if (fileInput.current) fileInput.current.value = "";
  }

  function removeMedia(item: MediaItem) {
    setMedia((current) => current.filter((entry) => entry.id !== item.id));
  }

  return (
    <div className="min-h-screen bg-[#f5f3ee] text-[#191917]">
      <aside className={`fixed inset-y-0 left-0 z-40 w-[260px] border-r border-black/10 bg-[#191917] p-6 text-white transition-transform lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex items-center justify-between"><a href="/" className="font-display text-[26px] font-bold tracking-[-0.08em]">vend<span className="text-[#e95735]">o</span>ra<span className="text-[#e95735]">.</span></a><button onClick={() => setSidebarOpen(false)} className="rounded-full p-2 hover:bg-white/10 lg:hidden"><X className="h-5 w-5" /></button></div>
        <div className="mt-14"><p className="mb-4 px-3 text-[10px] font-bold uppercase tracking-[0.22em] text-white/35">Gestão da loja</p><nav className="space-y-1">{navItems.map(([label, Icon]) => <button key={label} onClick={() => selectSection(label)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition ${active === label ? "bg-[#e95735] text-white" : "text-white/55 hover:bg-white/8 hover:text-white"}`}><Icon className="h-4 w-4" />{label}</button>)}</nav></div>
        <div className="absolute bottom-6 left-6 right-6 rounded-2xl border border-white/10 bg-white/5 p-4"><div className="mb-3 flex items-center gap-2 text-xs font-bold"><span className="h-2 w-2 rounded-full bg-[#76d19c]" /> Loja online</div><p className="text-xs leading-5 text-white/45">Produtos e alterações do catálogo são sincronizados com a loja.</p></div>
      </aside>

      <div className="lg:pl-[260px]"><header className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-black/10 bg-[#f5f3ee]/90 px-5 backdrop-blur-xl sm:px-8"><div className="flex items-center gap-4"><button onClick={() => setSidebarOpen(true)} className="rounded-full p-2 hover:bg-black/5 lg:hidden"><Menu /></button><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#e95735]">Back office</p><h1 className="font-display text-xl font-semibold tracking-tight">{active}</h1></div></div><div className="flex items-center gap-4"><a href="/" className="hidden text-xs font-bold text-black/45 hover:text-black sm:block">Ver loja <ChevronRight className="inline h-3 w-3" /></a><div className="hidden text-right sm:block"><p className="text-xs font-bold">{user.name}</p><p className="text-[10px] text-black/40">{user.email}</p></div><div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e7c3b8] text-xs font-bold">{user.name.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase()}</div><button onClick={async () => { await logout(); window.location.replace("/admin/login"); }} className="rounded-full border border-black/15 px-3 py-2 text-[11px] font-bold hover:border-[#e95735] hover:text-[#e95735]">Sair</button></div></header>

        <main className="mx-auto max-w-[1400px] px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
          {active === "Visão geral" && <Overview products={products} orders={orders} published={published} userName={user.name} historicalCustomerCount={historicalCustomerCount} liveCustomerCount={new Set(orders.map(order => order.customerKey || order.customer.trim().toLowerCase() + "|" + order.location.trim().toLowerCase())).size} onTogglePublished={() => setPublished((value) => !value)} onSection={selectSection} />}
          {active === "Produtos" && <ProductManager products={products} showForm={showProductForm} setShowForm={setShowProductForm} form={productForm} setForm={setProductForm} onSave={saveProduct} onCancel={resetProductForm} onEdit={editProduct} onToggle={toggleProductStatus} onDelete={(id) => { setProducts((current) => current.filter((product) => product.id !== id)); void adminSupabaseRequest(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" }).catch(error => console.error("[Admin] Falha ao apagar produto.", error)); }} />}
          {active === "Conteúdo visual" && <MediaManager media={media} fileInput={fileInput} onUpload={handleUpload} onRemove={removeMedia} published={published} onTogglePublished={() => setPublished((value) => !value)} />}
          {active === "Encomendas" && <OrderManager orders={orders} onStatusChange={changeOrderStatus} />}
          {active === "Pagamentos" && <PaymentAttemptManager attempts={paymentAttempts} />}
          {active === "Clientes" && <CustomerManager orders={orders} historicalCount={historicalCustomerCount} />}
          {active === "Definições" && <SettingsManager settings={settings} products={products} onSave={setSettings} />}
        </main>
      </div>
    </div>
  );
}

function Overview({ products, orders, published, userName, historicalCustomerCount, liveCustomerCount, onTogglePublished, onSection }: { products: Product[]; orders: Order[]; published: boolean; userName: string; historicalCustomerCount: number; liveCustomerCount: number; onTogglePublished: () => void; onSection: (section: string) => void }) {
  const publishedCount = products.filter((product) => product.status === "Publicado").length;
  const paidOrders = orders.filter((order) => order.paid);
  const totalSales = paidOrders.reduce((sum, order) => sum + (Number(order.total.replace(/[^0-9,.-]/g, "").replace(",", ".")) || 0), 0);
  return <><div className="mb-10 flex flex-col justify-between gap-5 md:flex-row md:items-end"><div><p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]"><Sparkles className="h-3.5 w-3.5" /> Olá, {userName.split(/\s+/)[0]}</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em] sm:text-5xl">A sua loja em movimento.</h2><p className="mt-3 text-sm text-black/50">Gerir produtos, campanhas e conteúdos num só lugar.</p></div><button onClick={() => onSection("Produtos")} className="flex w-fit items-center gap-2 rounded-full bg-[#e95735] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#ca4328]"><Plus className="h-4 w-4" /> Novo produto</button></div><div className="mb-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[["Vendas confirmadas", `${totalSales.toFixed(2).replace(".", ",")} MZN`, paidOrders.length ? `${paidOrders.length} pagamentos confirmados` : "Sem pagamentos confirmados", BarChart3], ["Encomendas", String(orders.length), "Dados reais", ShoppingBag], ["Produtos publicados", String(publishedCount), `${products.length - publishedCount} rascunhos`, Package], ["Clientes", (historicalCustomerCount + liveCustomerCount).toLocaleString("pt-MZ"), historicalCustomerCount.toLocaleString("pt-MZ") + " históricos + novos clientes", Users]].map(([label, value, trend, Icon]) => <div key={label as string} className="rounded-2xl border border-black/10 bg-white p-5"><div className="mb-7 flex items-center justify-between"><p className="text-xs font-bold uppercase tracking-wider text-black/45">{label as string}</p><Icon className="h-4 w-4 text-[#e95735]" /></div><p className="font-display text-3xl font-semibold tracking-tight">{value as string}</p><p className="mt-2 text-xs font-semibold text-[#3d9463]">{trend as string}</p></div>)}</div><div className="grid gap-6 xl:grid-cols-[1.25fr_0.75fr]"><section className="rounded-2xl border border-black/10 bg-white p-5 sm:p-7"><div className="mb-6 flex items-center justify-between"><div><h3 className="font-display text-xl font-semibold tracking-tight">Produtos recentes</h3><p className="mt-1 text-xs text-black/45">Gerir catálogo e disponibilidade</p></div><button onClick={() => onSection("Produtos")} className="text-xs font-bold text-[#e95735]">Ver todos <ChevronRight className="inline h-3 w-3" /></button></div><div className="space-y-3">{products.slice(0, 4).map((product) => <div key={product.id} className="flex items-center gap-3 rounded-xl bg-[#f8f6f1] p-3"><img src={product.image} alt="" className="h-11 w-11 rounded-xl object-cover" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{product.name}</p><p className="text-xs text-black/45">{product.type} · {product.price}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${product.status === "Publicado" ? "bg-[#e3f3e8] text-[#3d9463]" : "bg-[#f7e7d5] text-[#ab6d2e]"}`}>{product.status}</span></div>)}</div></section><section className="rounded-2xl bg-[#191917] p-6 text-white sm:p-7"><div className="mb-8 flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#e95735]">Conteúdo em destaque</p><h3 className="mt-2 font-display text-2xl font-semibold tracking-tight">Hero da homepage</h3></div><button aria-label="Alternar publicação" onClick={onTogglePublished} className={`flex h-7 w-12 items-center rounded-full p-1 transition ${published ? "bg-[#e95735]" : "bg-white/20"}`}><span className={`h-5 w-5 rounded-full bg-white transition ${published ? "translate-x-5" : "translate-x-0"}`} /></button></div><div className="relative aspect-[1.45] overflow-hidden rounded-xl"><img src="https://images.unsplash.com/photo-1596462502278-27bfdc403348?w=1200&q=85" alt="Campanha de beleza" className="h-full w-full object-cover" /><div className="absolute inset-x-3 bottom-3 flex items-center justify-between rounded-lg bg-black/35 px-3 py-2 backdrop-blur"><span className="text-xs font-bold">Campanha Cresce & Brilha</span>{published ? <span className="flex items-center gap-1 text-[10px] text-[#a9e8bd]"><Check className="h-3 w-3" /> Publicado</span> : <span className="text-[10px] text-white/55">Oculto</span>}</div></div><button onClick={() => onSection("Conteúdo visual")} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-3 text-xs font-bold transition hover:bg-white/10"><ImagePlus className="h-4 w-4" /> Gerir conteúdo</button></section></div></>;
}

function ProductManager({ products, showForm, setShowForm, form, setForm, onSave, onCancel, onEdit, onToggle, onDelete }: { products: Product[]; showForm: boolean; setShowForm: (value: boolean) => void; form: { name: string; type: string; price: string; tag: string; image: string }; setForm: React.Dispatch<React.SetStateAction<{ name: string; type: string; price: string; tag: string; image: string }>>; onSave: (event: React.FormEvent<HTMLFormElement>) => void; onCancel: () => void; onEdit: (product: Product) => void; onToggle: (id: string) => void; onDelete: (id: string) => void }) {
  function chooseImage(file?: File) {
    if (!file) return;
    compressImage(file).then((image) => setForm((current) => ({ ...current, image }))).catch(() => window.alert("Não foi possível processar esta imagem."));
  }
  return <><div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Catálogo</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em]">Produtos</h2><p className="mt-3 text-sm text-black/50">Crie, edite, publique e troque a imagem de cada produto.</p></div><button onClick={() => setShowForm(true)} className="flex w-fit items-center gap-2 rounded-full bg-[#e95735] px-5 py-3 text-sm font-bold text-white"><Plus className="h-4 w-4" /> Novo produto</button></div>{showForm && <form onSubmit={onSave} className="mb-6 grid gap-4 rounded-2xl border border-black/10 bg-white p-5 sm:grid-cols-2 sm:p-7"><div className="sm:col-span-2"><h3 className="font-display text-xl font-semibold">{form.name ? "Editar produto" : "Novo produto"}</h3></div><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Nome do produto" className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm outline-none focus:border-[#e95735]" /><select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm outline-none focus:border-[#e95735]"><option>Skincare</option><option>Haircare</option><option>Barbear</option><option>Lábios</option></select><input required value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} placeholder="Preço, ex.: 24,90" className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm outline-none focus:border-[#e95735]" /><input value={form.tag} onChange={(event) => setForm({ ...form, tag: event.target.value })} placeholder="Etiqueta, ex.: Novo" className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm outline-none focus:border-[#e95735]" /><label className="flex items-center gap-3 rounded-xl border border-dashed border-black/20 bg-[#f8f6f1] px-4 py-3 text-xs font-bold"><Upload className="h-4 w-4 text-[#e95735]" />{form.image ? "Imagem seleccionada" : "Alterar imagem do produto"}<input type="file" accept="image/*" onChange={(event) => chooseImage(event.target.files?.[0])} className="hidden" /></label>{form.image && <img src={form.image} alt="Pré-visualização" className="h-20 w-20 rounded-xl object-cover" />}<div className="flex gap-3 sm:col-span-2"><button type="submit" className="inline-flex items-center gap-2 rounded-full bg-[#191917] px-5 py-3 text-sm font-bold text-white"><Save className="h-4 w-4" /> Guardar</button><button type="button" onClick={onCancel} className="rounded-full border border-black/15 px-5 py-3 text-sm font-bold">Cancelar</button></div></form>}<div className="overflow-x-auto rounded-2xl border border-black/10 bg-white"><table className="w-full min-w-[720px] text-left"><thead><tr className="border-b border-black/10 text-[10px] font-bold uppercase tracking-wider text-black/40"><th className="p-5">Produto</th><th className="p-5">Categoria</th><th className="p-5">Preço</th><th className="p-5">Estado</th><th className="p-5 text-right">Acções</th></tr></thead><tbody>{products.map((product) => <tr key={product.id} className="border-b border-black/5 last:border-0"><td className="p-5"><div className="flex items-center gap-3"><img src={product.image} alt="" className="h-12 w-12 rounded-xl object-cover" /><div><p className="text-sm font-bold">{product.name}</p><p className="mt-1 text-xs text-black/45">{product.tag}</p></div></div></td><td className="p-5 text-xs text-black/50">{product.type}</td><td className="p-5 text-sm font-semibold">{product.price}</td><td className="p-5"><button onClick={() => onToggle(product.id)} className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${product.status === "Publicado" ? "bg-[#e3f3e8] text-[#3d9463]" : "bg-[#f7e7d5] text-[#ab6d2e]"}`}>{product.status}</button></td><td className="p-5"><div className="flex justify-end gap-2"><button aria-label={`Editar ${product.name}`} onClick={() => onEdit(product)} className="rounded-full p-2 text-black/45 hover:bg-black/5 hover:text-black"><Pencil className="h-4 w-4" /></button><button aria-label={`Apagar ${product.name}`} onClick={() => onDelete(product.id)} className="rounded-full p-2 text-black/45 hover:bg-[#fff0ed] hover:text-[#e95735]"><Trash2 className="h-4 w-4" /></button></div></td></tr>)}</tbody></table></div></>;
}

function MediaManager({ media, fileInput, onUpload, onRemove, published, onTogglePublished }: { media: MediaItem[]; fileInput: React.RefObject<HTMLInputElement | null>; onUpload: (file?: File) => void; onRemove: (item: MediaItem) => void; published: boolean; onTogglePublished: () => void }) {
  return <><div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Conteúdo visual</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em]">Media Studio</h2><p className="mt-3 text-sm text-black/50">Adicione imagens e vídeos para campanhas e destaques.</p></div><button onClick={() => fileInput.current?.click()} className="flex w-fit items-center gap-2 rounded-full bg-[#191917] px-5 py-3 text-sm font-bold text-white"><Upload className="h-4 w-4" /> Adicionar media</button><input ref={fileInput} type="file" accept="image/*,video/*" className="hidden" onChange={(event) => onUpload(event.target.files?.[0])} /></div><div className="mb-6 flex items-center justify-between rounded-2xl border border-black/10 bg-white p-5"><div><p className="text-sm font-bold">Destaque da homepage</p><p className="mt-1 text-xs text-black/45">Controla a publicação da campanha principal.</p></div><button aria-label="Alternar publicação" onClick={onTogglePublished} className={`flex h-7 w-12 items-center rounded-full p-1 transition ${published ? "bg-[#e95735]" : "bg-black/15"}`}><span className={`h-5 w-5 rounded-full bg-white transition ${published ? "translate-x-5" : "translate-x-0"}`} /></button></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{media.map((item) => <div key={item.id} className="relative aspect-video overflow-hidden rounded-2xl bg-black">{item.type === "image" ? <img src={item.url} alt={item.name} className="h-full w-full object-cover" /> : <video src={item.url} className="h-full w-full object-cover" controls />}<button aria-label={`Remover ${item.name}`} onClick={() => onRemove(item)} className="absolute right-3 top-3 rounded-full bg-white/90 p-2 text-[#e95735]"><Trash2 className="h-4 w-4" /></button><span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-bold text-white">{item.name}</span></div>)}<button onClick={() => fileInput.current?.click()} className="flex aspect-video flex-col items-center justify-center rounded-2xl border border-dashed border-black/20 bg-white transition hover:border-[#e95735] hover:bg-[#fff8f5]"><div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#f5d9d1] text-[#e95735]"><Plus /></div><span className="text-sm font-bold">Adicionar imagem ou vídeo</span><span className="mt-1 text-xs text-black/40">JPG, PNG, MP4 ou MOV</span></button></div></>;
}

function OrderManager({ orders, onStatusChange }: { orders: Order[]; onStatusChange: (id: string, status: Order["status"]) => void }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("Todas");
  const visibleOrders = orders.filter(order => {
    const matchesQuery = [order.id, order.customer, order.location].some(value => value.toLowerCase().includes(query.toLowerCase()));
    return matchesQuery && (statusFilter === "Todas" || order.status === statusFilter);
  });
  const pendingCount = orders.filter(order => !order.paid).length;
  return <><div className="mb-8"><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Operação</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em]">Encomendas</h2><p className="mt-3 text-sm text-black/50">{orders.length} encomendas · {pendingCount} aguardam confirmação de pagamento.</p></div><div className="mb-5 flex flex-col gap-3 sm:flex-row"><label className="flex h-12 flex-1 items-center gap-3 rounded-xl border border-black/10 bg-white px-4"><Search className="h-4 w-4 shrink-0 text-black/35"/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Pesquisar por pedido, cliente ou localização" className="min-w-0 flex-1 bg-transparent text-sm outline-none"/></label><select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="h-12 rounded-xl border border-black/10 bg-white px-4 text-sm font-semibold outline-none focus:border-[#e95735]"><option>Todas</option><option>Novo</option><option>Pago</option><option>Em preparação</option></select></div><div className="overflow-x-auto rounded-2xl border border-black/10 bg-white"><table className="w-full min-w-[760px] text-left"><thead><tr className="border-b border-black/10 text-[10px] font-bold uppercase tracking-wider text-black/40"><th className="p-5">Pedido</th><th className="p-5">Cliente</th><th className="p-5">Localização</th><th className="p-5">Total</th><th className="p-5">Pagamento</th><th className="p-5">Estado</th></tr></thead><tbody>{visibleOrders.map((order) => <tr key={order.id} className="border-b border-black/5 last:border-0"><td className="p-5 text-sm font-bold">{order.id}</td><td className="p-5 text-sm">{order.customer}</td><td className="p-5 text-xs text-black/50">{order.location}</td><td className="p-5 text-sm font-semibold">{order.total}</td><td className="p-5 text-xs font-bold">{order.method}</td><td className="p-5"><select value={order.status} onChange={(event) => onStatusChange(order.id, event.target.value as Order["status"])} className={`rounded-full border-0 px-3 py-2 text-[10px] font-bold outline-none ${order.status === "Pago" ? "bg-[#e3f3e8] text-[#3d9463]" : order.status === "Em preparação" ? "bg-[#e9e3d8] text-black/65" : "bg-[#fff0ed] text-[#a13c27]"}`}><option>Novo</option><option value="Pago" disabled>Pago</option><option>Em preparação</option></select></td></tr>)}{visibleOrders.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-sm text-black/45">Nenhuma encomenda corresponde à pesquisa.</td></tr>}</tbody></table></div></>;
}

function CustomerManager({ orders, historicalCount }: { orders: Order[]; historicalCount: number }) {
  const [query, setQuery] = useState("");
  const allCustomers = orders.reduce<Array<{ id: string; customer: string; location: string; orderCount: number; totalSpent: number }>>((list, order) => {
    const key = order.customerKey || `${order.customer.trim().toLowerCase()}|${order.location.trim().toLowerCase()}`;
    const existing = list.find(customer => customer.id === key);
    const amount = Number(order.total.replace(/[^0-9,.-]/g, "").replace(",", ".")) || 0;
    if (existing) {
      existing.orderCount += 1;
      if (order.paid) existing.totalSpent += amount;
    } else {
      list.push({ id: key, customer: order.customer, location: order.location, orderCount: 1, totalSpent: order.paid ? amount : 0 });
    }
    return list;
  }, []);
  const customers = allCustomers.filter(customer => customer.customer.toLowerCase().includes(query.toLowerCase()) || customer.location.toLowerCase().includes(query.toLowerCase()));
  return <><div className="mb-8"><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Relacionamento</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em]">Clientes</h2><p className="mt-3 text-sm text-black/50">{(historicalCount + allCustomers.length).toLocaleString("pt-MZ")} clientes no total: {historicalCount.toLocaleString("pt-MZ")} históricos e {allCustomers.length.toLocaleString("pt-MZ")} identificados pelas novas encomendas. Os registos históricos são contabilizados sem inventar nomes ou contactos.</p></div><div className="mb-5 flex max-w-md items-center gap-3 rounded-xl border border-black/10 bg-white px-4"><Search className="h-4 w-4 text-black/35" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Pesquisar cliente ou localização" className="h-12 flex-1 bg-transparent text-sm outline-none" /></div><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{customers.map((customer) => <div key={customer.id} className="rounded-2xl border border-black/10 bg-white p-5"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e7c3b8] text-xs font-bold">{customer.customer.split(" ").map((part) => part[0]).slice(0, 2).join("")}</div><div><p className="text-sm font-bold">{customer.customer}</p><p className="mt-1 text-xs text-black/45">{customer.orderCount} {customer.orderCount === 1 ? "encomenda" : "encomendas"}</p></div></div><div className="mt-5 space-y-2 border-t border-black/10 pt-4 text-xs"><div className="flex justify-between gap-3"><span className="text-black/45">Localização</span><span className="text-right font-semibold">{customer.location || "Não indicada"}</span></div><div className="flex justify-between gap-3"><span className="text-black/45">Total pago</span><span className="font-semibold">{customer.totalSpent.toLocaleString("pt-MZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MZN</span></div></div></div>)}{customers.length === 0 && <div className="rounded-2xl border border-dashed border-black/20 p-8 text-sm text-black/50">Nenhum cliente encontrado.</div>}</div></>;
}

function SettingsManager({ settings, products, onSave }: { settings: StoreSettings; products: Product[]; onSave: (settings: StoreSettings) => void }) {
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);
  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(draft);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2200);
  }
  return <><div className="mb-8"><p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#e95735]">Configuração</p><h2 className="font-display text-4xl font-medium tracking-[-0.06em]">Definições</h2><p className="mt-3 text-sm text-black/50">Actualize os dados públicos e de contacto da loja.</p></div><form onSubmit={save} className="max-w-2xl space-y-5 rounded-2xl border border-black/10 bg-white p-5 sm:p-8"><label className="flex flex-col gap-2 text-xs font-bold">Nome da loja<input value={draft.storeName} onChange={(event) => setDraft({ ...draft, storeName: event.target.value })} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]" /></label><label className="flex flex-col gap-2 text-xs font-bold">WhatsApp comercial<input value={draft.whatsapp} onChange={(event) => setDraft({ ...draft, whatsapp: event.target.value })} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]" /></label><label className="flex flex-col gap-2 text-xs font-bold">Email de contacto<input type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]" /></label><label className="flex flex-col gap-2 text-xs font-bold">Moeda<select value={draft.currency} onChange={(event) => setDraft({ ...draft, currency: event.target.value })} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]"><option>MZN</option></select></label><label className="flex flex-col gap-2 text-xs font-bold">Produto do botão da campanha<select value={draft.featuredProductId ?? ""} onChange={(event) => setDraft({ ...draft, featuredProductId: event.target.value })} className="h-12 rounded-xl border border-black/15 bg-[#f8f6f1] px-4 text-sm font-normal outline-none focus:border-[#e95735]"><option value="">Seleccionar produto publicado</option>{products.filter((product) => product.status === "Publicado").map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select><span className="font-normal text-black/45">Este produto fica ligado ao botão Comprar agora abaixo da campanha.</span></label><div className="flex items-center gap-4"><button type="submit" className="inline-flex items-center gap-2 rounded-full bg-[#191917] px-5 py-3 text-sm font-bold text-white"><Save className="h-4 w-4" /> Guardar definições</button>{saved && <span className="flex items-center gap-2 text-xs font-bold text-[#3d9463]"><Check className="h-4 w-4" /> Guardado</span>}</div></form></>;
}
