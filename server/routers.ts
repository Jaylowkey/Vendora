import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { getPaytedPayment, linkPaytedPayment, markPaytedPayment } from "./paytedState";
import { createOrder, getOrderPaymentStatus, updateOrderPayment } from "./db";
import { randomUUID } from "node:crypto";

export const appRouter = router({
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  checkout: router({
    createPayment: publicProcedure
      .input(z.object({
        amount: z.number().positive().max(999999.99),
        name: z.string().min(2).max(128),
        phone: z.string().min(7).max(18),
        whatsapp: z.string().min(7).max(18),
        email: z.string().email().max(256).optional(),
        province: z.string().min(2).max(40),
        city: z.string().min(2).max(50),
        bairro: z.string().min(2).max(80),
        postalCode: z.string().min(3).max(12),
        items: z.array(z.object({ id: z.string().max(80).optional(), name: z.string().min(1).max(128), price: z.number().positive().max(999999.99) })).min(1).max(50),
        method: z.enum(["mpesa", "emola"]),
      }))
      .mutation(async ({ input }) => {
        const secretKey = process.env.PAYTED_SECRET_KEY;
        if (!secretKey) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O serviço de pagamentos ainda não está configurado." });
        }

        // A URL pode ser alterada no ambiente do servidor caso a conta Payted
        // tenha um gateway sandbox separado. Uma chave pk_... não é uma URL;
        // nesse caso usamos o endpoint oficial e mantemos a chave pública
        // separada, sem a usar para autenticar pagamentos.
        const defaultApiBaseUrl = "https://pay.ted.co.mz";
        const configuredBaseUrl = process.env.PAYTED_API_BASE_URL?.trim();
        const apiBaseUrl = configuredBaseUrl && !configuredBaseUrl.startsWith("pk_")
          ? configuredBaseUrl.replace(/\/+$/, "")
          : defaultApiBaseUrl;
        const isSupportedKey = /^sk_(test|prod|sandbox)_/.test(secretKey);
        if (!isSupportedKey) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "O serviço de pagamentos está com uma configuração inválida. Contacte o suporte.",
          });
        }

        const calculatedAmount = Number(input.items.reduce((sum, item) => sum + item.price, 0).toFixed(2));
        if (Math.abs(calculatedAmount - input.amount) > 0.01) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "O total do carrinho não corresponde ao valor do pagamento." });
        }
        const referenceId = `VND-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;
        await createOrder({
          reference: referenceId,
          customerName: input.name,
          phone: input.phone,
          whatsapp: input.whatsapp,
          email: input.email,
          province: input.province,
          city: input.city,
          bairro: input.bairro,
          postalCode: input.postalCode,
          amount: calculatedAmount,
          paymentMethod: input.method,
          items: input.items.map((item) => ({ productId: item.id, name: item.name, price: item.price })),
        });
        const digits = input.phone.replace(/\D/g, "");
        const normalizedPhone = digits.startsWith("258") ? digits : `258${digits.replace(/^0/, "")}`;
        const customerNumber = normalizedPhone.replace(/^258/, "").replace(/^0/, "");
        const payload = {
          app_id: Number(process.env.PAYTED_APP_ID ?? "1"),
          valor_total: Number(input.amount.toFixed(2)),
          referencia_externa: referenceId,
          parceiro_email: input.email,
          percentagem_app: 100,
          percentagem_parceiro: 0,
          metodo: input.method,
          numero_cliente: customerNumber,
          metadata: {
            nome: input.name,
            telefone: normalizedPhone,
            whatsapp: input.whatsapp,
            provincia: input.province,
            cidade: input.city,
            bairro: input.bairro,
            codigo_postal: input.postalCode,
            metodo: input.method,
          },
        };

        let response: Response;
        try {
          response = await fetch(`${apiBaseUrl}/api/debit`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${secretKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(payload),
          });
        } catch (error) {
          await updateOrderPayment(referenceId, undefined, "failed");
          throw new TRPCError({ code: "BAD_GATEWAY", message: "Não foi possível contactar o serviço de pagamentos. Tente novamente." });
        }
        const responseText = await response.text();
        let data: unknown = {};
        try {
          data = responseText ? JSON.parse(responseText) : {};
        } catch {
          data = { raw: responseText.slice(0, 300) };
        }
        if (!response.ok) {
          await updateOrderPayment(referenceId, undefined, "failed");
          console.error("[Payted] createPayment failed", response.status, data);
          const rawProviderMessage = typeof data === "object" && data !== null && "message" in data && typeof data.message === "string" ? data.message : typeof data === "object" && data !== null && "erro" in data && typeof data.erro === "string" ? data.erro : response.status === 404 ? `A rota ${apiBaseUrl}/api/debit não foi encontrada. Confirme a URL da API Payted no dashboard.` : `O gateway devolveu HTTP ${response.status}.`;
          const providerMessage = /saldo insuficiente/i.test(rawProviderMessage) ? (input.method === "mpesa" ? "Saldo insuficiente na sua conta M-Pesa." : "Saldo insuficiente na sua conta e-Mola.") : "Não foi possível processar o pagamento. Tente novamente.";
          throw new TRPCError({ code: "BAD_REQUEST", message: providerMessage });
        }
        const result = data as { success?: boolean; mensagem?: string; message?: string; pagamento_id?: string; status?: string; transacao_id?: string; payment?: { id?: string; status?: string } };
        const paymentId = result.pagamento_id ?? result.payment?.id;
        const providerStatus = result.status?.toLowerCase();
        const normalizedStatus = result.success === false || providerStatus === "erro" || providerStatus === "failed" ? "failed"
          : providerStatus === "pago" || providerStatus === "paid" || providerStatus === "completed" ? "completed" : "pending";
        linkPaytedPayment(paymentId, referenceId);
        markPaytedPayment(referenceId, normalizedStatus, paymentId);
        await updateOrderPayment(referenceId, paymentId, normalizedStatus);
        return {
          ...result,
          reference: referenceId,
          message: result.message ?? result.mensagem ?? (result.success === false ? "O débito directo não foi confirmado." : "Pedido de débito directo enviado."),
          payment: result.payment ?? { id: result.pagamento_id, status: normalizedStatus },
        };
      }),
    paymentStatus: publicProcedure
      .input(z.object({ reference: z.string().min(5).max(100) }))
      .query(async ({ input }) => {
        const status = await getOrderPaymentStatus(input.reference);
        return { reference: input.reference, status: status ?? getPaytedPayment(input.reference) };
      }),
  }),

  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

export type AppRouter = typeof appRouter;
