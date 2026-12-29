import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { NetShopApiError, assertNetshopConfigured, createNetshopCharge, createOrder, getOrderPaymentStatus } from "./netshop";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(() => ({ success: true } as const)),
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
        items: z.array(z.object({
          id: z.string().uuid(),
          name: z.string().min(1).max(128).optional(),
          price: z.number().positive().max(999999.99).optional(),
          quantity: z.number().int().min(1).max(50).optional(),
        })).min(1).max(50),
        method: z.enum(["mpesa", "emola"]),
      }))
      .mutation(async ({ input }) => {
        try { assertNetshopConfigured(input.method); } catch {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O pagamento ainda não está disponível. Tente novamente mais tarde." });
        }
        let order: Awaited<ReturnType<typeof createOrder>>;
        try {
          order = await createOrder({
            customerName: input.name,
            phone: input.phone,
            whatsapp: input.whatsapp,
            email: input.email,
            province: input.province,
            city: input.city,
            bairro: input.bairro,
            postalCode: input.postalCode,
            amount: input.amount,
            paymentMethod: input.method,
            items: input.items.map(item => ({ productId: item.id, quantity: item.quantity ?? 1 })),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          const clientMessage = /cart_total_changed/i.test(message)
            ? "O preço de um produto foi actualizado. Actualize o carrinho e tente novamente."
            : /product_unavailable|invalid_product/i.test(message)
              ? "Um dos produtos já não está disponível. Actualize o carrinho."
              : "Não foi possível registar a encomenda. Verifique o carrinho e tente novamente.";
          console.error("[Checkout] order creation failed", message.slice(0, 120));
          throw new TRPCError({ code: "BAD_REQUEST", message: clientMessage });
        }
        try {
          const payment = await createNetshopCharge({
            amount: Number(order.amount),
            method: input.method,
            phone: input.phone,
            email: input.email,
            reference: order.reference,
            orderId: order.id,
            customerName: input.name,
          });
          return {
            reference: order.reference,
            trackingNumber: order.tracking_number,
            status: payment.status,
            message: payment.status === "completed"
              ? "Pagamento confirmado. A sua encomenda foi registada."
              : payment.status === "failed"
                ? "Não foi possível concluir o pagamento. Pode tentar novamente."
                : "Pedido de pagamento enviado. Confirme a operação no seu telemóvel.",
          };
        } catch (error) {
          // Definitive client/configuration errors must not be misreported as pending.
          if (error instanceof NetShopApiError && [400, 401, 403, 404, 422].includes(error.status)) {
            throw new TRPCError({
              code: error.status === 400 || error.status === 422 ? "BAD_REQUEST" : "BAD_GATEWAY",
              message: error.status === 422
                ? "O pagamento não pôde ser iniciado. Verifique o número e tente novamente."
                : error.status === 401 || error.status === 403
                  ? "O pagamento está temporariamente indisponível. Tente novamente mais tarde."
                  : "Não foi possível iniciar o pagamento. Verifique os dados e tente novamente.",
            });
          }
          // A timeout is ambiguous: the provider may have received the request.
          // Reconcile by the order reference before telling the customer to retry.
          try {
            const reconciled = await getOrderPaymentStatus(order.reference);
            if (reconciled === "pending") {
              return {
                reference: order.reference,
                trackingNumber: order.tracking_number,
                status: "pending" as const,
                message: "Pedido de pagamento enviado. Confirme no seu telemóvel e aguarde a actualização.",
              };
            }
            if (reconciled === "completed") {
              return {
                reference: order.reference,
                trackingNumber: order.tracking_number,
                status: "completed" as const,
                message: "Pagamento confirmado. A sua encomenda foi registada.",
              };
            }
          } catch {
            // Do not expose provider or infrastructure details to the customer.
          }
          const message = error instanceof Error ? error.message : "";
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: message.includes("número moçambicano")
              ? message
              : "Não foi possível iniciar o pagamento. Verifique o número e tente novamente.",
          });
        }
      }),
    paymentStatus: publicProcedure
      .input(z.object({ reference: z.string().min(5).max(100) }))
      .query(async ({ input }) => {
        try {
          const status = await getOrderPaymentStatus(input.reference);
          return { reference: input.reference, status: status ?? "pending" };
        } catch {
          throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "Não foi possível actualizar o estado do pagamento." });
        }
      }),
  }),
});

export type AppRouter = typeof appRouter;
