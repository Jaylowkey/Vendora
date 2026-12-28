import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assertNetshopConfigured, verifyNetshopWebhook } from "./netshop";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("private checkout configuration", () => {
  it("requires a private API key and a six-digit wallet identifier", () => {
    vi.stubEnv("NETSHOP_API_KEY", "ns_live_test_key");
    vi.stubEnv("NETSHOP_WALLET_ID", "123456");
    expect(() => assertNetshopConfigured()).not.toThrow();

    vi.stubEnv("NETSHOP_WALLET_ID", "invalid");
    expect(() => assertNetshopConfigured()).toThrow();
  });
});

describe("payment webhook signature", () => {
  it("accepts a valid SHA-256 HMAC signature", () => {
    const secret = "vendora-test-secret";
    const body = Buffer.from('{"id":"evt_test_1","type":"charge.paid"}');
    vi.stubEnv("NETSHOP_WEBHOOK_SECRET", secret);
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    expect(verifyNetshopWebhook(body, signature)).toBe(true);
  });

  it("rejects missing or altered signatures", () => {
    vi.stubEnv("NETSHOP_WEBHOOK_SECRET", "vendora-test-secret");
    const body = Buffer.from('{"id":"evt_test_1"}');
    expect(verifyNetshopWebhook(body, undefined)).toBe(false);
    expect(verifyNetshopWebhook(body, "0".repeat(64))).toBe(false);
  });
});
