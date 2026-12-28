export type PaytedPaymentStatus = "pending" | "completed" | "failed" | "cancelled";

const paymentStatuses = new Map<string, PaytedPaymentStatus>();
const paymentReferences = new Map<string, string>();

export function linkPaytedPayment(paymentId: string | undefined, reference: string) {
  if (paymentId) paymentReferences.set(paymentId, reference);
}

export function markPaytedPayment(reference: string | undefined, status: string | undefined, paymentId?: string) {
  const resolvedReference = reference ?? (paymentId ? paymentReferences.get(paymentId) : undefined);
  if (!resolvedReference) return;
  const normalized = status?.toLowerCase();
  const next: PaytedPaymentStatus = normalized === "completed" || normalized === "pago" || normalized === "paid" ? "completed" : normalized === "failed" || normalized === "erro" || normalized === "error" ? "failed" : normalized === "cancelled" || normalized === "cancelado" ? "cancelled" : "pending";
  paymentStatuses.set(resolvedReference, next);
}

export function getPaytedPayment(reference: string): PaytedPaymentStatus {
  return paymentStatuses.get(reference) ?? "pending";
}
