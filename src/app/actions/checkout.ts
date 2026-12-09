"use server";

import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { z } from "zod";
import { redirect } from "next/navigation";
import { GEORGIA_REGIONS, getStore } from "@/config/store";
import { quoteCart, type Quote } from "@/lib/orders/quote";
import { applyPaymentResult, CheckoutError, createOrder, getOrderForCustomer, getPayment, orderUrl, startPayment }
  from "@/lib/orders/service";
import { checkoutReceipt, ReservationFailure } from "@/lib/orders/showcase";
import { cancelCustomerInstallment } from "@/lib/orders/tbc-checkout";
import { cookies } from "next/headers";
import { externalBank, paymentsMode } from "@/lib/payments/providers";
import type { MessageKey } from "@/i18n";
import { normalizePhone } from "@/lib/phone";

const cartSchema = z.array(z.object({ productId: z.string().max(64), qty: z.number().int().min(1).max(999) })).max(100);

/** Current prices and availability for whatever is in the browser's cart. */
export async function quoteAction(items: unknown): Promise<Quote> {
  const parsed = cartSchema.safeParse(items);
  return quoteCart(parsed.success ? parsed.data : []);
}

const formSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) ctx.addIssue({ code: "custom", message: "phone" });
    return n ?? "";
  }),
  email: z.union([z.literal(""), z.email().max(200)]).optional(),
  deliveryMethod: z.enum(["pickup", "delivery"]),
  region: z.string().max(80).optional(),
  city: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
  comment: z.string().trim().max(1000).optional(),
  bankProvider: z.enum(["bog-sandbox", "flitt-sandbox", "tbc-installment-sandbox"]).optional(),
  paymentMethod: z.enum(["card", "installment", "cash"]),
  terms: z.literal("on"),
});

/** Address is required for delivery. Checked separately so every missing field is reported at once. */
function deliveryErrors(v: Record<string, string>) {
  const e: string[] = [];
  if (v.deliveryMethod !== "delivery") return e;
  if (!(GEORGIA_REGIONS as readonly string[]).includes(v.region)) e.push("region");
  if (!v.city.trim()) e.push("city");
  if (!v.address.trim()) e.push("address");
  return e;
}

export interface CheckoutState {
  ok?: boolean;
  resetAttempt?: boolean;
  redirectUrl?: string;
  formError?: MessageKey;
  fieldErrors?: Partial<Record<string, MessageKey>>;
  quote?: Quote;
  values?: Record<string, string>;
}

export async function placeOrderAction(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const values = Object.fromEntries(
    ["name", "phone", "email", "deliveryMethod", "region", "city", "address", "comment", "paymentMethod", "terms"]
      .map((k) => [k, String(form.get(k) ?? "")]),
  );
  const termsVersion = getStore().termsVersion;
  if (form.get("termsVersion") !== termsVersion) return { formError: "checkout.error.terms_changed", values };
  let items: unknown = [];
  try { items = JSON.parse(String(form.get("items") ?? "[]")); } catch { /* treated as empty */ }
  const cart = cartSchema.safeParse(items);
  if (!cart.success || !cart.data.length) return { formError: "checkout.error.empty_cart", values };

  let displayedPrices: Record<string, number> = {};
  try {
    displayedPrices = z.record(z.string(), z.number().int().nonnegative()).parse(JSON.parse(String(form.get("prices"))));
  } catch { /* Re-quote a form opened before displayed prices were introduced. */ }
  const parsed = formSchema.safeParse({ ...values, bankProvider: form.get("bankProvider") || undefined });
  const missing = deliveryErrors(values);
  if (!parsed.success || missing.length) {
    const fieldErrors: CheckoutState["fieldErrors"] = {};
    for (const issue of parsed.success ? [] : parsed.error.issues) {
      const key = String(issue.path[0]);
      fieldErrors[key] = key === "phone" ? "checkout.error.phone" : key === "email" ? "checkout.error.email"
        : key === "terms" ? "checkout.error.terms" : "checkout.error.required";
    }
    for (const key of missing) fieldErrors[key] = "checkout.error.required";
    return { fieldErrors, values };
  }

  try {
    const { order, redirectUrl } = await createOrder({ ...parsed.data, checkoutId: String(form.get("checkoutId") ?? ""), items: cart.data, displayedPrices,
      pickupId:parsed.data.deliveryMethod==="pickup" ? String(form.get("pickupId")||"") || undefined : undefined,
      displayedDeliveryFee: Number(form.get("deliveryFee") ?? -1), displayedTariffRevision: Number(form.get("tariffRevision") ?? -1), email: parsed.data.email || null,
                                                termsVersion });
    if (externalBank(order.bankProvider)) await rememberOrder(order.number!, order.accessToken);
    return { ok: true, redirectUrl };
  } catch (e) {
    if (e instanceof ReservationFailure) {
      const pending = e.reason === "pending";
      return { formError: pending ? "checkout.error.reservation_pending" : e.reason === "changed" ? "checkout.error.attempt_changed" : "checkout.error.stock_unconfirmed",
        resetAttempt: e.reason === "declined", values };
    }
    if (e instanceof CheckoutError) {
      const quote = e.code === "cart_changed" || e.code === "stock_unconfirmed" ? await quoteCart(cart.data) : undefined;
      return { formError: `checkout.error.${e.code}` as MessageKey, quote, values };
    }
    console.error("checkout failed", e);
    return { formError: "checkout.error.generic", values };
  }
}

async function rememberOrder(number: string, token: string) {
  (await cookies()).set("order_" + number, token, { httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/order/" + number, maxAge: 7 * 86400 });
}

export async function resumeCheckoutAction(id: string) {
  if (!z.uuidv4().safeParse(id).success) return {state:"missing", url:null};
  const reservation = await checkoutReceipt(id);
  if (reservation.state !== "missing" || !["bog-sandbox", "bank-sandbox"].includes(paymentsMode())) return reservation;
  const db = await getDb();
  const [row] = await db.select({ number: schema.orders.number, accessToken: schema.orders.accessToken })
    .from(schema.cardCheckoutReceipts).innerJoin(schema.orders, eq(schema.orders.id, schema.cardCheckoutReceipts.orderId))
    .where(and(eq(schema.cardCheckoutReceipts.id, id), eq(schema.cardCheckoutReceipts.storeId, getStore().id)));
  return row ? { state: "accepted", url: orderUrl(row) } : reservation;
}

/** Customer retries a failed online payment from the order page. */
export async function retryPaymentAction(form: FormData) {
  const number = String(form.get("number") ?? "");
  const token = String(form.get("t") ?? "");
  const data = await getOrderForCustomer(number, token);
  if (data && externalBank(data.order.bankProvider)) {
    const latest = data.payments[0], expected = String(form.get("attempt") ?? "");
    if (latest && latest.id !== expected || data.order.status !== "pending_payment") redirect(orderUrl(data.order));
    await rememberOrder(number, token);
    redirect(await startPayment(data.order, data.order.paymentMethod as "card" | "installment", expected));
  }
  if (data && ["bog-sandbox", "bank-sandbox"].includes(paymentsMode()) && data.order.paymentMethod === "card") {
    const latest = data.payments[0];
    if (data.order.status !== "pending_payment" || data.order.paymentStatus === "paid" || (latest && latest.provider !== "bog-sandbox")) redirect(orderUrl(data.order));
    const expected = String(form.get("attempt") ?? "");
    if (latest && expected !== latest.id) redirect(orderUrl(data.order));
    redirect(await startPayment(data.order, "card", expected));
  }
  if (data?.payments[0]?.provider === "bog-sandbox") redirect(orderUrl(data.order));
  if (!data || data.order.paymentStatus !== "failed" || data.order.status !== "pending_payment"
      || (data.order.paymentMethod !== "card" && data.order.paymentMethod !== "installment")) {
    redirect(data ? orderUrl(data.order) : "/");
  }
  if (data.order.deliveryMethod === "delivery" && data.order.deliveryFee === null) redirect(orderUrl(data.order));
  const current = await quoteCart(data.items.map(i => ({ productId: i.productId, qty: i.quantity })));
  if (current.problems.some(p => p.kind === "stock_unconfirmed" || p.kind === "unavailable")) {
    redirect(orderUrl(data.order) + "&payment_blocked=stock");
  }
  const url = await startPayment(data.order, data.order.paymentMethod as "card" | "installment");
  redirect(url);
}

export async function cancelInstallmentAction(form: FormData) {
  const data = await getOrderForCustomer(String(form.get("number") ?? ""), String(form.get("t") ?? ""), false);
  if (!data) redirect("/");
  const pay = data.payments[0];
  if (pay && pay.id === form.get("attempt")) await cancelCustomerInstallment(data.order, pay);
  redirect(orderUrl(data.order));
}

/** Test bank only: simulates the bank's answer, then sends the customer back like a real bank would. */
export async function mockPayAction(form: FormData) {
  if (paymentsMode() !== "test") throw new Error("mock payments are disabled");   // off on public production
  const paymentId = String(form.get("paymentId") ?? "");
  const outcome = String(form.get("outcome") ?? "");
  if (!["succeeded", "failed", "cancelled"].includes(outcome)) throw new Error("bad outcome");
  const found = await getPayment(paymentId);
  if (!found || found.payment.provider !== "mock") redirect("/");
  await applyPaymentResult(paymentId, outcome as "succeeded" | "failed" | "cancelled", { simulated: true });
  redirect(orderUrl(found.order));
}
