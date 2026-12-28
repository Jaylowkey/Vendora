import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createNetshopCharge, createOrder, getOrderPaymentStatus, updateOrderPayment } from "./netshop";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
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
        items: z.array(z.object({
          id: z.string().uuid(),
          name: z.string().min(1).max(128).optional(),
          price: z.number().positive().max(999999.99).optional(),
          quantity: z.number().int().min(1).max(50).optional(),
        })).min(1).max(50),
        method: z.enum(["mpesa", "emola"]),
      }))
      .mutation(async ({ input }) => {
        let order: Awaited<ReturnType<typeof createOrder>>;
        try {
          order = await createOrder({
            reference: "",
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
          await updateOrderPayment(order.reference, undefined, "failed").catch(() => {});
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
