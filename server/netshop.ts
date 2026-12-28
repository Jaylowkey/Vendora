import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export type PaymentStatus = "pending" | "completed" | "failed" | "cancelled";

class NetShopApiError extends Error {
  constructor(readonly status: number, readonly providerCode: string) {
    super("Payment API request failed");
    this.name = "NetShopApiError";
  }
}

type CheckoutOrderInput = {
  customerName: string;
  phone: string;
  whatsapp: string;
  email?: string;
  province: string;
  city: string;
  bairro: string;
  postalCode: string;
  amount: number;
  paymentMethod: "mpesa" | "emola";
  items: Array<{ productId: string; quantity?: number }>;
};

type OrderRecord = {
  reference: string;
  payment_id: string | null;
  payment_status: PaymentStatus;
};

const supabaseUrl = () =>
  (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/+$/, "");
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";

function requireSupabaseConfig() {
  if (!supabaseUrl() || !serviceKey()) {
    throw new Error("Configuração interna da base de dados indisponível.");
  }
}

async function supabaseRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  requireSupabaseConfig();
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey(),
      Authorization: `Bearer ${serviceKey()}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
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

export function assertNetshopConfigured() {\n  netshopConfig();\n}\n\nfunction netshopConfig() {
  const apiKey = process.env.NETSHOP_API_KEY?.trim() || "";
  const walletId = process.env.NETSHOP_WALLET_ID?.trim() || "";
  const baseUrl = (process.env.NETSHOP_API_BASE_URL || "https://www.netshop.co.mz/api/v1").replace(/\/+$/, "");
  if (!/^ns_(live|test)_/.test(apiKey) || !/^\d{6}$/.test(walletId)) {
    throw new Error("O serviço de pagamento ainda não está configurado.");
  }
  return { apiKey, walletId, baseUrl };
}

async function netshopRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const config = netshopConfig();
  const response = await fetch(`${config.baseUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "X-Wallet-ID": config.walletId,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!response.ok) {
    const providerCode = typeof data?.error === "string" ? data.error : `HTTP_${response.status}`;
    console.error("[Payments] charge request failed", { status: response.status, code: providerCode });
    throw new Error(response.status === 422 ? "O pagamento não pôde ser iniciado. Verifique o número e tente novamente." : "Não foi possível iniciar o pagamento. Tente novamente.");
  }
  return data as T;
}

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  const local = digits.startsWith("00258") ? digits.slice(5) : digits.startsWith("258") ? digits.slice(3) : digits.replace(/^0/, "");
  if (!/^\d{9}$/.test(local)) throw new Error("Introduza um número moçambicano válido.");
  return `+258${local}`;
}

export async function createOrder(input: CheckoutOrderInput) {
  const reference = `VND-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const result = await supabaseRequest<{
    id: string; reference: string; tracking_number: string; amount: number;
  }>("rpc/create_checkout_order", {
    method: "POST",
    body: JSON.stringify({
      p_reference: reference,
      p_order: {
        customer_name: input.customerName,
        phone: input.phone,
        whatsapp: input.whatsapp,
        email: input.email || null,
        province: input.province,
        city: input.city,
        bairro: input.bairro,
        postal_code: input.postalCode,
      },
      p_items: input.items.map(item => ({ product_id: item.productId, quantity: item.quantity ?? 1 })),
      p_method: input.paymentMethod,
      p_expected_amount: input.amount,
    }),
  });
  return result;
}

export async function createNetshopCharge(input: {
  amount: number;
  method: "mpesa" | "emola";
  phone: string;
  email?: string;
  reference: string;
  orderId: string;
  customerName: string;
}) {
  const idempotencyKey = randomUUID();
  const result = await netshopRequest<{
    id?: string;
    status?: "paid" | "pending" | "failed";
    reference?: string;
    failed_reason?: string | null;
    provider?: unknown;
  }>("/charges", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({
      amount: Number(input.amount.toFixed(2)),
      currency: "MZN",
      method: input.method,
      msisdn: normalizePhone(input.phone),
      ...(input.email ? { customer_email: input.email } : {}),
      reference: input.reference,
      metadata: { order_id: input.orderId, customer_name: input.customerName },
    }),
  });
  const status: PaymentStatus = result.status === "paid" ? "completed" : result.status === "failed" ? "failed" : "pending";
  await updateOrderPayment(input.reference, result.id, status);
  return { id: result.id ?? null, status, reference: input.reference };
}

export async function updateOrderPayment(reference: string, paymentId: string | undefined, status: PaymentStatus) {
  const query = new URLSearchParams({ reference: `eq.${reference}`, payment_status: "eq.pending" });
  await supabaseRequest<unknown>(`orders?${query.toString()}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      payment_status: status,
      ...(paymentId ? { payment_id: paymentId } : {}),
      ...(status === "completed" ? { order_status: "confirmed" } : {}),
      updated_at: new Date().toISOString(),
    }),
  });
}

async function getOrder(reference: string) {
  const query = new URLSearchParams({
    select: "reference,payment_id,payment_status",
    reference: `eq.${reference}`,
    limit: "1",
  });
  const rows = await supabaseRequest<OrderRecord[]>(`orders?${query.toString()}`);
  return rows[0];
}

export async function getOrderPaymentStatus(reference: string): Promise<PaymentStatus | undefined> {
  const order = await getOrder(reference);
  if (!order) return undefined;
  if (order.payment_status !== "pending") return order.payment_status;
  try {
    const lookup = encodeURIComponent(order.payment_id || reference);
    const remote = await netshopRequest<{ status?: string }>(`/charges/${lookup}`);
    const status: PaymentStatus = remote.status === "paid" ? "completed" : remote.status === "failed" ? "failed" : "pending";
    if (status !== "pending") await updateOrderPayment(reference, order.payment_id || undefined, status);
    return status;
  } catch (error) {
    if (error instanceof NetShopApiError && error.status === 404) {
      await updateOrderPayment(reference, order.payment_id || undefined, "failed");
      return "failed";
    }
    if (error instanceof NetShopApiError && (error.status === 401 || error.status === 403)) {
      throw new Error("A configuração do serviço de pagamentos precisa de ser verificada.");
    }
    // A timeout or network error is not proof that the customer was not charged.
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
  const status = rawStatus === "paid" ? "paid" : rawStatus === "failed" ? "failed" : "pending";
  const reference = String(data.reference || data.metadata?.reference || event.reference || "");
  const paymentId = String(data.id || data.charge_id || data.payment_id || "");
  const eventId = String(event.id || event.event_id || data.event_id || createHmac("sha256", "vendora-webhook-id").update(rawBody).digest("hex"));
  if (!reference && !paymentId) throw new Error("Webhook sem referência de cobrança.");
  return supabaseRequest<boolean>("rpc/process_netshop_webhook", {
    method: "POST",
    body: JSON.stringify({
      p_event_id: eventId,
      p_order_reference: reference || null,
      p_payment_id: paymentId || null,
      p_event_type: eventType || null,
      p_status: status,
      p_payload: event,
    }),
  });
}
