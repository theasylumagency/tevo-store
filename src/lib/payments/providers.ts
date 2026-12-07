import "server-only";
import { openBankOrder, sandboxCredentials, signedCallback } from "./bog-sandbox";
import type { OnlineMethod, PaymentProvider } from "./types";

/** Built-in test bank: lets the whole order flow run end-to-end without bank credentials. */
export const mockProvider: PaymentProvider = {
  id: "mock",
  supports: () => true,
  async create(input) {
    return { redirectUrl: `/pay/mock/${input.paymentId}`, providerRef: `mock-${input.paymentId.slice(0, 8)}` };
  },
  async resolveCallback(req) {
    const body = (await req.json().catch(() => null)) as { paymentId?: string; outcome?: string } | null;
    if (!body?.paymentId || !["succeeded", "failed", "cancelled"].includes(body.outcome ?? "")) return null;
    return { paymentId: body.paymentId, outcome: body.outcome as "succeeded" | "failed" | "cancelled" };
  },
};

// Placeholder adapters must not become active merely because credentials exist.
const liveAdapterReady = { bog: false, tbc: false };

function credentials(prefix: string, storeId: string, keys: string[]) {
  const s = storeId.toUpperCase();
  const vals = keys.map((k) => process.env[`${prefix}_${k}_${s}`]);
  return vals.every(Boolean) ? vals as string[] : null;
}

/**
 * Bank of Georgia (online payments + installments). Each storefront has its own merchant,
 * so credentials are read per store: BOG_CLIENT_ID_<STORE>, BOG_CLIENT_SECRET_<STORE>.
 * TODO(payments stage): OAuth token → create order (card / installment) → redirect → callback → status check.
 */
export function bogProvider(storeId: string): PaymentProvider | null {
  if (!liveAdapterReady.bog || !credentials("BOG", storeId, ["CLIENT_ID", "CLIENT_SECRET"])) return null;
  return {
    id: "bog",
    supports: (m: OnlineMethod) => m === "card" || m === "installment",
    async create() { throw new Error("BOG integration is not implemented yet"); },
    async resolveCallback() { throw new Error("BOG integration is not implemented yet"); },
  };
}

/** TBC (TPay + installments). Credentials per store: TBC_API_KEY_<STORE>, TBC_CLIENT_ID_<STORE>, TBC_CLIENT_SECRET_<STORE>. */
export function tbcProvider(storeId: string): PaymentProvider | null {
  if (!liveAdapterReady.tbc || !credentials("TBC", storeId, ["API_KEY", "CLIENT_ID", "CLIENT_SECRET"])) return null;
  return {
    id: "tbc",
    supports: (m: OnlineMethod) => m === "card" || m === "installment",
    async create() { throw new Error("TBC integration is not implemented yet"); },
    async resolveCallback() { throw new Error("TBC integration is not implemented yet"); },
  };
}

/**
 * test = built-in mock bank (never on a public site unless ALLOW_TEST_PAYMENTS=1, e.g. a password-protected staging)
 * live = real bank providers (only methods whose credentials are configured)
 * off  = online payment hidden; customers can still order with "pay on delivery"
 * Default: test in development, off in production.
 */
export function paymentsMode(): "test" | "bog-sandbox" | "live" | "off" {
  const m = process.env.PAYMENTS_MODE ?? (process.env.NODE_ENV === "production" ? "off" : "test");
  if (m === "bog-sandbox") return m;
  if (m === "live") return "live";
  if (m === "test") return process.env.NODE_ENV !== "production" || process.env.ALLOW_TEST_PAYMENTS === "1" ? "test" : "off";
  return "off";
}

export function sandboxProvider(storeId: string): PaymentProvider | null {
  if (!sandboxCredentials(storeId)) return null;
  return { id: "bog-sandbox", supports: method => method === "card",
    async create(input) {
      if (input.method !== "card" || input.deliveryFee === undefined) throw new Error("Invalid sandbox payment");
      const bank = await openBankOrder(storeId, { attemptId: input.paymentId, total: input.amount, ttl: input.ttl,
        deliveryFee: input.deliveryFee, items: input.items }, input.callbackUrl, input.returnUrl);
      return { providerRef: bank.bankId, redirectUrl: bank.redirectUrl };
    },
    async resolveCallback(req) {
      const event = signedCallback(Buffer.from(await req.arrayBuffer()), req.headers.get("Callback-Signature"));
      return event ? { paymentId: event.attemptId, providerRef: event.bankId, outcome: "pending" } : null;
    } };
}

/** Which provider handles a method for this store. Test mode always uses the mock bank. */
export function providerFor(method: OnlineMethod, storeId: string): PaymentProvider | null {
  const mode = paymentsMode();
  if (mode === "bog-sandbox") return method === "card" ? sandboxProvider(storeId) : null;
  if (mode === "off") return null;
  if (mode === "test") return mockProvider;
  const candidates = [bogProvider(storeId), tbcProvider(storeId)].filter(Boolean) as PaymentProvider[];
  return candidates.find((p) => p.supports(method)) ?? null;
}

export function providerById(id: string, storeId: string): PaymentProvider | null {
  if (id === "bog-sandbox") return sandboxProvider(storeId);
  if (id === "mock") return paymentsMode() === "test" ? mockProvider : null;
  if (id === "bog") return bogProvider(storeId);
  if (id === "tbc") return tbcProvider(storeId);
  return null;
}

/** Payment methods a customer can actually use right now (cash always; online only with a working provider). */
export function availablePaymentMethods(storeId: string, configured: readonly ("card" | "installment" | "cash")[]) {
  return configured.filter((m) => m === "cash" || providerFor(m, storeId) !== null);
}
