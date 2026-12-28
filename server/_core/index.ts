import "dotenv/config";
import crypto from "node:crypto";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { markPaytedPayment, type PaytedPaymentStatus } from "../paytedState";
import { updateOrderPayment } from "../db";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.post("/api/payted/webhook", express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
    const secret = process.env.PAYTED_WEBHOOK_SECRET ?? process.env.PAYTED_SECRET_KEY;
    const signature = req.header("X-Payted-Signature");
    if (!secret || !signature) return res.status(401).json({ error: "Assinatura Payted em falta" });
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const received = Buffer.from(signature, "utf8");
    const calculated = Buffer.from(expected, "utf8");
    if (received.length !== calculated.length || !crypto.timingSafeEqual(received, calculated)) {
      return res.status(401).json({ error: "Assinatura Payted inválida" });
    }
    try {
      const event = JSON.parse(rawBody.toString("utf8")) as { event?: string; data?: { id?: string; status?: string; reference?: string } };
      const rawStatus = (event.data?.status ?? event.event?.replace("payment.", "") ?? "pending").toLowerCase();
      const status: PaytedPaymentStatus = ["paid", "pago", "completed", "success", "successful"].includes(rawStatus) ? "completed"
        : ["failed", "erro", "error", "declined"].includes(rawStatus) ? "failed"
        : ["cancelled", "cancelado", "canceled"].includes(rawStatus) ? "cancelled" : "pending";
      markPaytedPayment(event.data?.reference, status, event.data?.id);
      await updateOrderPayment(event.data?.reference, event.data?.id, status);
      console.info("[Payted] webhook recebido", { event: event.event, paymentId: event.data?.id, status, reference: event.data?.reference });
      return res.status(204).send();
    } catch (error) {
      console.error("[Payted] webhook processing failed", error instanceof Error ? error.message : "unknown error");
      return res.status(400).json({ error: "Payload Payted inválido ou não foi possível actualizar a encomenda" });
    }
  });
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT");
  server.on("error", error => { console.error("Server failed:", error.message); process.exit(1); });
  server.listen(port, "0.0.0.0", () => console.log(`Server listening on port ${port}`));
}

startServer().catch(error => { console.error(error); process.exit(1); });
