import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export type PaymentStatus = "pending" | "completed" | "failed" | "cancelled";

export class NetShopApiError extends Error {
  constructor(readonly status: number, readonly providerCode: string) {
    super("Payment API request failed");
    this.name = "NetShopApiError";
  }
}

type CheckoutOrderInput = {
  customerName: string; phone: string; whatsapp: string; email?: string;
  province: string; city: string; bairro: string; postalCode: string;
  amount: number; paymentMethod: "mpesa" | "emola";
  items: Array<{ productId: string; quantity?: number }>;
};
type OrderRecord = {
  reference: string; payment_id: string | null; payment_status: PaymentStatus;
  payment_method: "mpesa" | "emola";
};
const supabaseUrl = () => (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
function requireSupabaseConfig() {
  if (!supabaseUrl() || !serviceKey()) throw new Error("Configuração interna da base de dados indisponível.");
}
async function supabaseRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  requireSupabaseConfig();
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init, headers: { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}`,
      "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const code = typeof data?.code === "string" ? data.code : `HTTP_${response.status}`;
    console.error("[Supabase] request failed", { path, code });
    throw new Error("Não foi possível guardar ou consultar a encomenda.");
  }
  return data as T;
}
export function assertNetshopConfigured(method: "mpesa" | "emola") { netshopConfig(method); }
function netshopConfig(method: "mpesa" | "emola") {
  const apiKey = process.env.NETSHOP_API_KEY?.trim() || "";
  const walletId = ((method === "mpesa"
    ? process.env.NETSHOP_MPESA_WALLET_ID
    : process.env.NETSHOP_EMOLA_WALLET_ID) || "").trim();
  const baseUrl = (process.env.NETSHOP_API_BASE_URL || "https://www.netshop.co.mz/api/v1").replace(/\/+$/, "");
  if (!/^ns_(live|test)_/.test(apiKey) || !/^\d{6}$/.test(walletId))
    throw new Error("O serviço de pagamento ainda não está configurado para este método.");
  return { apiKey, walletId, baseUrl };
}
async function netshopRequest<T>(path: string, method: "mpesa" | "emola", init: RequestInit = {}): Promise<T> {
  const config = netshopConfig(method);
  const response = await fetch(`${config.baseUrl}${path}`, {
    ...init, headers: { Authorization: `Bearer ${config.apiKey}`, "X-Wallet-ID": config.walletId,
      "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const providerCode = typeof data?.error === "string" ? data.error : `HTTP_${response.status}`;
    console.error("[Payments] charge request failed", { status: response.status, code: providerCode });
    throw new NetShopApiError(response.status, providerCode);
  }
  return data as T;
}
function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("00258") ? digits.slice(5) : digits.startsWith("258") ? digits.slice(3) : digits.replace(/^0/, "");
  if (!/^\d{9}$/.test(local)) throw new Error("Introduza um número moçambicano válido.");
  return `+258${local}`;
}
export async function recordPaymentAttempt(input: { amount: number; method: "mpesa" | "emola" }) {
  try {
    const rows = await supabaseRequest<Array<{ id: string }>>("payment_attempts?select=id", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        amount: Number(input.amount.toFixed(2)),
        payment_method: input.method,
        status: "attempted",
      }),
    });
    return rows[0]?.id;
  } catch (error) {
    console.error("[Payments] could not record attempt", error instanceof Error ? error.message : "unknown");
    return undefined;
  }
}

export async function updatePaymentAttempt(
  id: string | undefined,
  patch: { orderId?: string; reference?: string; status?: "attempted" | "pending" | "completed" | "failed"; providerCode?: string | null; failureReason?: string | null },
) {
  if (!id) return;
  try {
    await supabaseRequest<unknown>(`payment_attempts?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        ...(patch.orderId ? { order_id: patch.orderId } : {}),
        ...(patch.reference ? { order_reference: patch.reference } : {}),
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.providerCode !== undefined ? { provider_code: patch.providerCode } : {}),
        ...(patch.failureReason !== undefined ? { failure_reason: patch.failureReason } : {}),
        updated_at: new Date().toISOString(),
      }),
    });
  } catch (error) {
    console.error("[Payments] could not update attempt", error instanceof Error ? error.message : "unknown");
  }
}

export async function createOrder(input: CheckoutOrderInput) {
  const reference = `VND-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  return supabaseRequest<{ id: string; reference: string; tracking_number: string; amount: number }>("rpc/create_checkout_order", {
    method: "POST", body: JSON.stringify({
      p_reference: reference,
      p_order: { customer_name: input.customerName, phone: input.phone, whatsapp: input.whatsapp,
        email: input.email || null, province: input.province, city: input.city, bairro: input.bairro, postal_code: input.postalCode },
      p_items: input.items.map(item => ({ product_id: item.productId, quantity: item.quantity ?? 1 })),
      p_method: input.paymentMethod, p_expected_amount: input.amount,
    }),
  });
}
export async function createNetshopCharge(input: {
  amount: number; method: "mpesa" | "emola"; phone: string; email?: string;
  reference: string; orderId: string; customerName: string; attemptId?: string;
}) {
  const result = await netshopRequest<{ id?: string; status?: "paid" | "pending" | "failed"; failed_reason?: string; error_code?: string }>("/charges", input.method, {
    method: "POST", headers: { "Idempotency-Key": randomUUID() },
    body: JSON.stringify({
      amount: Number(input.amount.toFixed(2)), currency: "MZN", method: input.method,
      msisdn: normalizePhone(input.phone), ...(input.email ? { customer_email: input.email } : {}),
      reference: input.reference, metadata: { order_id: input.orderId, customer_name: input.customerName },
    }),
  });
  const status: PaymentStatus = result.status === "paid" ? "completed" : result.status === "failed" ? "failed" : "pending";
  await updateOrderPayment(input.reference, result.id, status);
  await updatePaymentAttempt(input.attemptId, {
    orderId: input.orderId,
    reference: input.reference,
    status,
    providerCode: result.error_code || null,
    failureReason: status === "failed" ? result.failed_reason || "O operador móvel recusou ou não concluiu o pagamento." : null,
  });
  return { id: result.id ?? null, status, reference: input.reference };
}
export async function updateOrderPayment(reference: string, paymentId: string | undefined, status: PaymentStatus) {
  const query = new URLSearchParams({ reference: `eq.${reference}`, payment_status: "eq.pending" });
  await supabaseRequest<unknown>(`orders?${query.toString()}`, {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ payment_status: status, ...(paymentId ? { payment_id: paymentId } : {}),
      ...(status === "completed" ? { order_status: "confirmed" } : {}), updated_at: new Date().toISOString() }),
  });
  const attemptStatus = status === "completed" ? "completed" : status === "failed" ? "failed" : "pending";
  await supabaseRequest<unknown>(`payment_attempts?order_reference=eq.${encodeURIComponent(reference)}&status=in.(attempted,pending)`, {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      status: attemptStatus,
      failure_reason: status === "failed" ? "O pagamento foi recusado ou não foi concluído pelo operador móvel." : null,
      updated_at: new Date().toISOString(),
    }),
  });
}
async function getOrder(reference: string) {
  const query = new URLSearchParams({ select: "reference,payment_id,payment_status,payment_method",
    reference: `eq.${reference}`, limit: "1" });
  const rows = await supabaseRequest<OrderRecord[]>(`orders?${query.toString()}`);
  return rows[0];
}
export async function getOrderPaymentStatus(reference: string): Promise<PaymentStatus | undefined> {
  const order = await getOrder(reference);
  if (!order) return undefined;
  if (order.payment_status !== "pending") return order.payment_status;
  try {
    const lookup = encodeURIComponent(order.payment_id || reference);
    const remote = await netshopRequest<{ status?: string }>(`/charges/${lookup}`, order.payment_method);
    const status: PaymentStatus = remote.status === "paid" ? "completed" : remote.status === "failed" ? "failed" : "pending";
    if (status !== "pending") await updateOrderPayment(reference, order.payment_id || undefined, status);
    return status;
  } catch (error) {
    if (error instanceof NetShopApiError && error.status === 404) return order.payment_status;
    if (error instanceof NetShopApiError && (error.status === 401 || error.status === 403))
      throw new Error("A configuração do serviço de pagamentos precisa de ser verificada.");
    return order.payment_status;
  }
}
export function verifyNetshopWebhook(rawBody: Buffer, signature: string | undefined) {
  const secret = process.env.NETSHOP_WEBHOOK_SECRET || "";
  if (!secret || !signature) return false;
  const receivedHex = signature.replace(/^sha256=/i, "").trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(receivedHex)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(receivedHex, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
export async function processNetshopWebhook(rawBody: Buffer) {
  const event = JSON.parse(rawBody.toString("utf8")) as Record<string, any>;
  const data = (event.data && typeof event.data === "object" ? event.data : event) as Record<string, any>;
  const eventType = String(event.type || event.event || event.event_type || "");
  const rawStatus = String(data.status || eventType.split(".").pop() || "pending").toLowerCase();
  const status = rawStatus === "paid" || rawStatus === "success" ? "paid" : rawStatus === "failed" ? "failed" : "pending";
  const reference = String(data.reference || data.metadata?.reference || event.reference || "");
  const paymentId = String(data.id || data.charge_id || data.payment_id || "");
  const eventId = String(event.id || event.event_id || data.event_id ||
    createHmac("sha256", "vendora-webhook-id").update(rawBody).digest("hex"));
  if (!reference && !paymentId) throw new Error("Webhook sem referência de cobrança.");
  const processed = await supabaseRequest<boolean>("rpc/process_netshop_webhook", {
    method: "POST", body: JSON.stringify({ p_event_id: eventId, p_order_reference: reference || null,
      p_payment_id: paymentId || null, p_event_type: eventType || null, p_status: status, p_payload: event }),
  });
  if (reference) {
    const attemptStatus = status === "paid" ? "completed" : status === "failed" ? "failed" : "pending";
    await supabaseRequest<unknown>(`payment_attempts?order_reference=eq.${encodeURIComponent(reference)}&status=in.(attempted,pending)`, {
      method: "PATCH", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        status: attemptStatus,
        provider_code: data.error_code || data.code || null,
        failure_reason: status === "failed" ? String(data.failed_reason || data.failure_reason || "O operador móvel recusou ou não concluiu o pagamento.") : null,
        updated_at: new Date().toISOString(),
      }),
    });
  }
  return processed;
}
