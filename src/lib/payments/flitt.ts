import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { uuid } from "./bog-sandbox";
import type { CreatePaymentInput, PaymentOutcome } from "./types";

// Shared published test merchant only. A live merchant must never use this adapter.
const merchant = 1549901;
type Fields = Record<string, string | number | null | undefined>;

export function flittSignature(fields: Fields) {
  const values = Object.keys(fields).sort()
    .filter(k => k !== "signature" && k !== "response_signature_string" && fields[k] != null && fields[k] !== "")
    .map(k => fields[k]);
  return createHash("sha1").update(["test", ...values].join("|")).digest("hex");
}

function signed(fields: Fields) {
  const value = fields.signature;
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value)
    && timingSafeEqual(Buffer.from(value), Buffer.from(flittSignature(fields)));
}

async function request(path: string, data: Fields) {
  const fields = { ...data, merchant_id: merchant };
  const res = await fetch("https://pay.flitt.com/api/" + path, { method: "POST", cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(10000), headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ request: { ...fields, signature: flittSignature(fields) } }) });
  if (!res.ok) throw new Error("Flitt HTTP " + res.status);
  const { response } = await res.json();
  if (response?.response_status !== "success") throw new Error("Flitt request unavailable");
  return response;
}

export async function openFlitt(input: CreatePaymentInput) {
  const back = new URL("/api/payments/flitt-sandbox/return", input.returnUrl);
  back.searchParams.set("order", input.orderNumber);
  const result = await request("checkout/url", { order_id: input.paymentId, currency: "GEL", amount: input.amount,
    order_desc: input.orderNumber, response_url: back.href, server_callback_url: input.callbackUrl, lang: "ka",
    lifetime: (input.ttl ?? 15) * 60, delayed: "N", preauth: "N" });
  const url = new URL(result.checkout_url);
  if (url.origin !== "https://pay.flitt.com" || url.username || url.password) throw new Error("Invalid Flitt checkout");
  return { redirectUrl: url.href, providerRef: input.paymentId };
}

export async function flittState(id: string, total: number): Promise<PaymentOutcome> {
  const data = await request("status/order_id", { order_id: id });
  if (!signed(data) || data.order_id !== id || String(data.merchant_id) !== String(merchant)
    || data.currency !== "GEL" || String(data.amount) !== String(total)) throw new Error("Flitt receipt mismatch");
  if (data.order_status === "approved") {
    if (data.tran_type !== "purchase" || data.actual_currency !== "GEL" || String(data.actual_amount) !== String(total))
      throw new Error("Flitt settlement amount mismatch");
    return "succeeded";
  }
  return data.order_status === "declined" ? "failed" : data.order_status === "expired" ? "cancelled" : "pending";
}

export async function flittCallback(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.order_id !== "string" || !uuid.test(body.order_id)
    || String(body.merchant_id) !== String(merchant) || !signed(body)) return null;
  // The shared test key is public. Only a fresh server-to-server receipt can settle an order.
  return { paymentId: body.order_id as string, providerRef: body.order_id as string, outcome: "pending" as const };
}
