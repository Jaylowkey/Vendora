import express from "express";
import type { Request, Response } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../server/routers";
import { createContext } from "../server/_core/context";
import { processNetshopWebhook, verifyNetshopWebhook } from "../server/netshop";

const app = express();

app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
  if (!verifyNetshopWebhook(rawBody, req.header("X-NetShop-Signature")))
    return res.status(401).json({ error: "Assinatura inválida" });
  try {
    await processNetshopWebhook(rawBody);
    return res.status(204).send();
  } catch (error) {
    console.error("[Payments] webhook processing failed", error instanceof Error ? error.message : "unknown error");
    return res.status(400).json({ error: "Não foi possível processar a confirmação." });
  }
});

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ limit: "2mb", extended: true }));
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/trpc", createExpressMiddleware({ router: appRouter, createContext }));

export default function handler(req: Request, res: Response) {
  const originalUrl = req.url || "/";
  const parsed = new URL(originalUrl, "http://localhost");
  const route = parsed.searchParams.get("__route");
  if (route) {
    parsed.searchParams.delete("__route");
    parsed.pathname = `/api/${route.replace(/^\/+/, "")}`;
    req.url = parsed.pathname + parsed.search;
  }
  return app(req, res);
}
