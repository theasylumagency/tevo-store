"use server";

import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { z } from "zod";
import { redirect } from "next/navigation";
import { GEORGIA_REGIONS, getStore } from "@/config/store";
import { destinationId, postalCode } from "@/lib/delivery/destinations";
import { quoteCart, type Quote } from "@/lib/orders/quote";
import { applyPaymentResult, changeStatus, CheckoutError, createOrder, getOrderForCustomer, getPayment, orderUrl, startPayment }
  from "@/lib/orders/service";
import { recoverCheckout, type CheckoutRecovery } from "@/lib/orders/checkout-recovery";
import { ReservationFailure } from "@/lib/orders/showcase";
import { cancelCustomerInstallment, reconcileTbcPayment } from "@/lib/orders/tbc-checkout";
import { cookies } from "next/headers";
import { acceptBogApple } from "@/lib/payments/bog-live";
import type { BankInteraction } from "@/lib/orders/tbc-checkout";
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
  destinationId: destinationId.optional(),
  postalCode: postalCode.optional(),
  city: z.string().trim().max(120).optional(),
  address: z.string().trim().max(300).optional(),
  comment: z.string().trim().max(1000).optional(),
  bankProvider: z.enum(["bog","tbc","mock","bog-sandbox","flitt-sandbox","tbc-installment","installment-simulation","tbc-installment-sandbox"]).optional(),
  walletKind: z.enum(["applePay","googlePay"]).optional(),
  walletBank: z.enum(["bog","tbc"]).optional(),
  sheetTotal: z.number().int().positive().optional(),
  loan: z.object({month:z.number().int().min(1).max(600), type:z.string().trim().min(1).max(100)}).optional(),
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
  wallet?: {number:string; access:string; attempt:string; local:string; session?:Record<string,unknown>; checkoutToken?:string};
  redirectUrl?: string;
  formError?: MessageKey;
  fieldErrors?: Partial<Record<string, MessageKey>>;
  quote?: Quote;
  values?: Record<string, string>;
}

export async function placeOrderAction(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const checkoutId = String(form.get("checkoutId") ?? "");
  if (!z.uuidv4().safeParse(checkoutId).success) return {formError:"checkout.error.generic"};
  const prior = await recoverCheckout(checkoutId);
  if (prior.url) return {ok:true, redirectUrl:prior.url};
  if (prior.state === "declined") return {formError:"checkout.error.stock_unconfirmed", resetAttempt:true};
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
  const walletKind = form.get("walletKind");
  const parsed = formSchema.safeParse({ ...values,
    destinationId: form.get("destinationId") || undefined, postalCode: form.get("postalCode") || undefined,
    bankProvider: form.get("bankProvider") || undefined,
    walletKind:walletKind || undefined, walletBank:form.get("walletBank") || undefined,
    sheetTotal: form.has("sheetTotal") ? Number(form.get("sheetTotal")) : undefined,
    loan:form.has("loanMonth") ? {month:Number(form.get("loanMonth")), type:form.get("loanType")} : undefined });
  const googleToken = form.get("googleToken");
  if (walletKind === "googlePay" && form.get("walletBank") === "bog" &&
      (typeof googleToken !== "string" || !googleToken.length || googleToken.length > 65536)) return {formError:"checkout.error.method_unavailable",values};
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
    let prepared:Pick<NonNullable<CheckoutState["wallet"]>,"attempt"|"session"|"checkoutToken"> | undefined;
    const interaction:BankInteraction | undefined = parsed.data.walletKind ? {
      wallet:{kind:parsed.data.walletKind,googleToken:typeof googleToken === "string" ? googleToken : undefined},
      ready:(attempt,result) => { prepared = {attempt,session:result.walletSession,checkoutToken:result.checkoutToken}; }
    } : undefined;
    const { order, redirectUrl } = await createOrder({ ...parsed.data, checkoutId, items: cart.data, displayedPrices,
      pickupId:parsed.data.deliveryMethod==="pickup" ? String(form.get("pickupId")||"") || undefined : undefined,
      displayedDeliveryFee: Number(form.get("deliveryFee") ?? -1), displayedTariffRevision: Number(form.get("tariffRevision") ?? -1), email: parsed.data.email || null,
                                                termsVersion }, {interaction});
    if (externalBank(order.bankProvider)) await rememberOrder(order.number!, order.accessToken);
    return { ok:true, redirectUrl, wallet:prepared ? {...prepared,local:orderUrl(order),number:order.number!,access:order.accessToken} : undefined };
  } catch (e) {
    if (e instanceof ReservationFailure) {
      const pending = e.reason === "pending";
      return { formError: pending ? "checkout.error.reservation_pending" : e.reason === "changed" ? "checkout.error.attempt_changed" : "checkout.error.stock_unconfirmed",
        resetAttempt: e.reason === "declined", values };
    }
    if (e instanceof CheckoutError) {
      const quote = e.code === "cart_changed" || e.code === "stock_unconfirmed" || e.code === "delivery_unconfirmed"
        ? await quoteCart(cart.data) : undefined;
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

export async function resumeCheckoutAction(id: string): Promise<CheckoutRecovery> {
  if (!z.uuidv4().safeParse(id).success) return {state:"missing"};
  return recoverCheckout(id);
}

/** Check the current attempt at the bank before continuing or retrying. A lookup outage is inconclusive. */
export async function retryPaymentAction(form: FormData) {
  const number = String(form.get("number") ?? ""), token = String(form.get("t") ?? "");
  const local = "/order/" + encodeURIComponent(number) + "?t=" + encodeURIComponent(token);
  const data = await getOrderForCustomer(number, token, "strict").catch(() => null);
  if (!data || data.order.status !== "pending_payment" || ["paid","refunded"].includes(data.order.paymentStatus)) redirect(local);
  const {order} = data, latest = data.payments[0], expected = String(form.get("attempt") ?? "");
  if ((latest?.id ?? "") !== expected || latest?.hubPending || order.paymentMethod === "cash") redirect(local);
  if (latest && latest.status === "pending") {
    // Only the already-open session can be resumed, including in a second tab.
    redirect(latest.redirectUrl || local);
  }
  if (latest && !["created","failed","cancelled"].includes(latest.status)) redirect(local);
  if (order.deliveryMethod === "delivery" && order.deliveryFee === null) redirect(local);
  if (latest?.provider === "mock") {
    const current = await quoteCart(data.items.map(i => ({productId:i.productId, qty:i.quantity})));
    if (current.problems.some(p => p.kind === "stock_unconfirmed" || p.kind === "unavailable")) redirect(local + "&payment_blocked=stock");
  }
  await rememberOrder(number,token);
  redirect(await startPayment(order, order.paymentMethod as "card" | "installment", expected));
}

/** Editing a declined purchase retires the old order under the same order lock used for retries. */
export async function editFailedCheckoutAction(id: string) {
  const prior = await resumeCheckoutAction(id);
  if (prior.state !== "failed") return false;
  try { await changeStatus(prior.number,"cancelled",null,"customer_checkout"); return true; }
  catch { return false; }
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

export async function completeApplePayment(number:string, access:string, attempt:string, encryptedPayment:string) {
  if (typeof encryptedPayment !== "string" || !encryptedPayment.length || encryptedPayment.length > 65536) return false;
  const data = await getOrderForCustomer(number,access,false);
  const pay = data?.payments[0];
  if (!pay || !data || pay.id !== attempt || pay.provider !== "bog" || data.order.bankProvider !== "bog" ||
      (pay.raw as {wallet?:string} | null)?.wallet !== "applePay" || !pay.providerRef ||
      pay.amount !== data.order.total || pay.currency !== "GEL") return false;
  if (pay.status === "succeeded") return true;
  if (pay.status !== "pending" || data.order.status !== "pending_payment" ||
      (pay.holdUntil && pay.holdUntil.getTime() <= Date.now())) return false;
  const db = await getDb();
  const tagged = await db.update(schema.payments).set({raw:{wallet:"applePay", submitted:true}}).where(and(
    eq(schema.payments.id,pay.id), eq(schema.payments.status,"pending"),
    sql`coalesce(${schema.payments.raw}->>'abandoned','false') = 'false'`)).returning({id:schema.payments.id});
  if (!tagged.length) return false;
  // The accept endpoint has its own stable v4 key, distinct from order creation.
  const key = (parseInt(pay.id[0],16) ^ 8).toString(16) + pay.id.slice(1);
  const accepted = await acceptBogApple(data.order.storeId,pay.providerRef,encryptedPayment,key);
  const refreshed = await getOrderForCustomer(number,access);
  return accepted && refreshed?.order.paymentStatus === "paid";
}

export async function abandonApplePayment(number:string, access:string, attempt:string) {
  const data = await getOrderForCustomer(number,access,false);
  const pay = data?.payments[0];
  if (!pay || !data || pay.id !== attempt || pay.provider !== "bog" || data.order.bankProvider !== "bog" ||
      data.order.status !== "pending_payment" || pay.status !== "pending") return;
  const db = await getDb();
  // A sheet closed before authorisation cannot be captured. An in-flight accept owns this attempt.
  const [cancelled] = await db.update(schema.payments).set({raw:{wallet:"applePay",abandoned:true}})
    .where(and(eq(schema.payments.id,pay.id),eq(schema.payments.status,"pending"),
      sql`${schema.payments.raw}->>'wallet' = 'applePay' and coalesce(${schema.payments.raw}->>'submitted','false') = 'false'`)).returning();
  if (cancelled) await reconcileTbcPayment(data.order,cancelled);
}

export async function cancelApplePaymentAction(form:FormData) {
  const number = String(form.get("number") ?? ""), token = String(form.get("t") ?? "");
  await abandonApplePayment(number,token,String(form.get("attempt") ?? ""));
  redirect("/order/" + encodeURIComponent(number) + "?t=" + encodeURIComponent(token));
}
