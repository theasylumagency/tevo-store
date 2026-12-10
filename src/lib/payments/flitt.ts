import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { uuid } from "./bog-sandbox";
import type { CreatePaymentInput, PaymentOutcome } from "./types";

// Shared published test merchant only. A live merchant must never use this adapter.
const testMerchant = {id:1549901, secret:"test"};
export function flittMerchant(store:string, live:boolean) {
  if (!live) return testMerchant;
  const id = Number(process.env["FLITT_MERCHANT_ID_" + store.toUpperCase()]);
  const secret = process.env["FLITT_SECRET_" + store.toUpperCase()];
  return Number.isSafeInteger(id) && id > 0 && id !== testMerchant.id && secret && secret !== "test" ? {id, secret} : null;
}
type Merchant = typeof testMerchant;
type Fields = Record<string, string | number | null | undefined>;

export function flittSignature(fields: Fields, secret = testMerchant.secret) {
  const values = Object.keys(fields).sort()
    .filter(k => k !== "signature" && k !== "response_signature_string" && fields[k] != null && fields[k] !== "")
    .map(k => fields[k]);
  return createHash("sha1").update([secret, ...values].join("|")).digest("hex");
}

function signed(fields: Fields, merchant:Merchant) {
  const value = fields.signature;
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value)
    && timingSafeEqual(Buffer.from(value), Buffer.from(flittSignature(fields, merchant.secret)));
}

async function request(path: string, data: Fields, merchant:Merchant) {
  const fields = { ...data, merchant_id: merchant.id };
  const res = await fetch("https://pay.flitt.com/api/" + path, { method: "POST", cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request: { ...fields, signature: flittSignature(fields, merchant.secret) } }) });
  if (!res.ok) throw new Error("Flitt HTTP " + res.status);
  const { response } = await res.json();
  if (response?.response_status !== "success") throw new Error("Flitt request unavailable");
  return response;
}

export async function openFlitt(input: CreatePaymentInput, merchant:Merchant = testMerchant) {
  const back = new URL("/api/payments/flitt-sandbox/return", input.returnUrl);
  back.searchParams.set("order", input.orderNumber);
  const result = await request(input.wallet ? "checkout/token" : "checkout/url", { order_id: input.paymentId, currency: "GEL", amount: input.amount,
    order_desc: input.orderNumber, response_url: back.href, server_callback_url: input.callbackUrl, lang: "ka",
    lifetime: (input.ttl ?? 15) * 60, delayed: "N", preauth: "N" }, merchant);
  if (input.wallet) {
    if (typeof result.token !== "string" || !/^[a-zA-Z0-9_-]{16,256}$/.test(result.token)) throw new Error("Invalid Flitt token");
    const local = new URL(input.returnUrl);
    return {providerRef:input.paymentId,redirectUrl:local.pathname + local.search,checkoutToken:result.token};
  }
  const url = new URL(result.checkout_url);
  if (url.origin !== "https://pay.flitt.com" || url.username || url.password) throw new Error("Invalid Flitt checkout");
  return { redirectUrl: url.href, providerRef: input.paymentId };
}

export async function flittState(id: string, total: number, merchant:Merchant = testMerchant): Promise<PaymentOutcome> {
  const data = await request("status/order_id", { order_id: id }, merchant);
  if (!signed(data, merchant) || data.order_id !== id || String(data.merchant_id) !== String(merchant.id)
    || data.currency !== "GEL" || String(data.amount) !== String(total)) throw new Error("Flitt receipt mismatch");
  if (data.order_status === "approved") {
    if (data.tran_type !== "purchase" || data.actual_currency !== "GEL" || String(data.actual_amount) !== String(total))
      throw new Error("Flitt settlement amount mismatch");
    return "succeeded";
  }
  return data.order_status === "declined" ? "failed" : data.order_status === "expired" ? "cancelled" : "pending";
}

export async function flittCallback(req: Request, merchant:Merchant = testMerchant) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.order_id !== "string" || !uuid.test(body.order_id)
    || String(body.merchant_id) !== String(merchant.id) || !signed(body, merchant)) return null;
  // The shared test key is public. Only a fresh server-to-server receipt can settle an order.
  return { paymentId: body.order_id as string, providerRef: body.order_id as string, outcome: "pending" as const };
}
