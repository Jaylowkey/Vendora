import express, { type Request, type Response } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../server/routers";
import { createContext } from "../server/_core/context";
import { processNetshopWebhook, verifyNetshopWebhook } from "../server/netshop";

const app = express();

// The webhook must receive the untouched body so its signature can be verified.
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
  if (!verifyNetshopWebhook(rawBody, req.header("X-NetShop-Signature"))) {
    return res.status(401).json({ error: "Invalid webhook signature" });
  }
  try {
    await processNetshopWebhook(rawBody);
    return res.status(204).send();
  } catch (error) {
    console.error("[Payments] webhook processing failed", error instanceof Error ? error.message : "unknown");
    return res.status(400).json({ error: "Could not process payment confirmation" });
  }
});

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.get("/api/health", (_req, res) => res.status(200).json({ ok: true, service: "vendora-api" }));
app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));

export default function handler(req: Request, res: Response) {
  return app(req, res);
}
