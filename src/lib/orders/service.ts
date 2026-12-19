import { hasStaffReservations, isShowcaseCatalog } from "@/lib/catalog/types";
import { lockedPublication } from "@/lib/catalog/published";
import { resolveTariff } from "@/lib/delivery/destinations";
import { allowsLocalPickup } from "@/lib/delivery/local-pickup";
import { publishedPickupPoints } from "@/lib/delivery/pickup";
import { siteUrl } from "@/lib/site";
import "server-only";
import { timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Order } from "@/db/schema";
import { getStore, type DeliveryMethod, type PaymentMethod } from "@/config/store";
import { notify } from "@/lib/notify";
import { checkoutRouting, selectCheckoutProvider, bankName } from "@/lib/payments/routing";
import { externalBank, providerById, providerFor } from "@/lib/payments/providers";
import { readBankState, uuid } from "@/lib/payments/bog-sandbox";
import { type BankInteraction, beginTbcCheckout, pollTbcPayments, reconcileTbcPayment } from "./tbc-checkout";
import { beginBankCheckout, lockCardCheckout } from "./bank-checkout";
import type { OnlineMethod, PaymentOutcome, WalletKind, LoanTerms } from "@/lib/payments/types";
import { quotePublication, type CartInputLine, type QuoteProblem } from "./quote";
import { canTransition, type OrderStatus } from "./status";
import { checkStaffTransition, existingAttempt, finishAttempt, stageAttempt, syncShowcaseCardPayment } from "./showcase";
import { insertValidatedOrder } from "./persist";

const { orders, orderItems, orderEvents, payments } = schema;

export interface CheckoutInput {
  checkoutId?: string;
  pickupId?: string;
  destinationId?: string;
  postalCode?: string;
  displayedDeliveryFee?: number;
  displayedTariffRevision?: number;
  bankProvider?: string;
  walletKind?: WalletKind;
  walletBank?: string;
  sheetTotal?: number;
  loan?: LoanTerms;
  items: CartInputLine[];
  displayedPrices?: Record<string, number>;
  name: string;
  phone: string;           // normalised +995XXXXXXXXX
  email?: string | null;
  deliveryMethod: DeliveryMethod;
  region?: string | null;
  city?: string | null;
  address?: string | null;
  comment?: string | null;
  paymentMethod: PaymentMethod;
}

export class CheckoutError extends Error {
  constructor(public code: "empty_cart" | "cart_changed" | "method_unavailable" | "stock_unconfirmed" | "delivery_unconfirmed" | "reservation_pending", public problems: QuoteProblem[] = []) {
    super(code);
  }
}

const baseUrl = siteUrl;
export function orderUrl(o: Pick<Order, "number" | "accessToken">) {
  return `/order/${o.number}?t=${o.accessToken}`;
}

export async function createOrder(input: CheckoutInput & { termsVersion: string }, opts: { acceptChanges?: boolean; interaction?:BankInteraction } = {}) {
  const store = getStore();
  if (!store.paymentMethods.includes(input.paymentMethod) || !store.deliveryMethods.includes(input.deliveryMethod)) {
    throw new CheckoutError("method_unavailable");
  }
  const online = input.paymentMethod !== "cash";
  if (!online && input.bankProvider) throw new CheckoutError("method_unavailable");
  const selected = online ? selectCheckoutProvider(await checkoutRouting(), input.paymentMethod as OnlineMethod, input.bankProvider, input.walletKind) : null;
  if (input.walletKind && (!selected || bankName(selected.id) !== input.walletBank || !opts.interaction?.wallet ||
      opts.interaction.wallet.kind !== input.walletKind || input.paymentMethod !== "card")) throw new CheckoutError("method_unavailable");
  if (selected?.id === "bog" && input.paymentMethod === "installment" && !input.loan) throw new CheckoutError("method_unavailable");
  if (input.loan && (selected?.id !== "bog" || input.paymentMethod !== "installment")) throw new CheckoutError("method_unavailable");
  if (online && !selected) throw new CheckoutError("method_unavailable");

  const db = await getDb();
  const id = input.checkoutId && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.checkoutId) ? input.checkoutId : undefined;
  const newBank = externalBank(selected?.id);
  const bankCard = newBank || selected?.id === "bog-sandbox";
  if (bankCard && (!id || !input.displayedPrices)) throw new CheckoutError("cart_changed");
  const outcome = await db.transaction(async (tx) => {
    if (id && await existingAttempt(tx, id, input)) return { attemptId: id };
    if (id) {
      const previous = await lockCardCheckout(tx, id, store.id, input);
      if (previous) return { order: previous, duplicate: true };
    }
    const catalog = await lockedPublication(tx, store.id);
    if (!catalog) throw new CheckoutError("empty_cart");
    const manual = hasStaffReservations(catalog);
    if ((store.id === "agrotrade" || isShowcaseCatalog(catalog)) && !manual) throw new CheckoutError("stock_unconfirmed");
    if (manual && online && !bankCard) throw new CheckoutError("method_unavailable");
    const resolved = await resolveTariff(tx,input);
    if ("error" in resolved) throw new CheckoutError(resolved.error);
    const quote = quotePublication(input.items, catalog, resolved.tariff);
    if (quote.problems.some(p => p.kind === "stock_unconfirmed")) throw new CheckoutError("stock_unconfirmed", quote.problems);
    if (!quote.lines.length) throw new CheckoutError("empty_cart", quote.problems);
    const pricesChanged = input.displayedPrices && quote.lines.some(l => input.displayedPrices![l.productId] !== l.unitPrice);
    if (pricesChanged || (quote.problems.length && !opts.acceptChanges)) throw new CheckoutError("cart_changed", quote.problems);
    const deliveryFee = input.deliveryMethod === "delivery" ? quote.deliveryFee : 0;
    // Unknown delivery is not free; an ordinary order requires complete terms.
    if (deliveryFee === null) throw new CheckoutError("delivery_unconfirmed");
    if (!Number.isSafeInteger(quote.subtotal + deliveryFee) || quote.subtotal + deliveryFee > 2147483647)
      throw new CheckoutError("cart_changed");
    if (input.deliveryMethod === "pickup") {
      if (!quote.tariff) {
        if (manual || !await allowsLocalPickup(tx)) throw new CheckoutError("delivery_unconfirmed");
        if (input.pickupId) throw new CheckoutError("cart_changed");
      } else if (!publishedPickupPoints(quote.tariff).some(p => p.id === input.pickupId)
        || (input.displayedTariffRevision !== undefined && input.displayedTariffRevision !== quote.tariff.revision)) {
        throw new CheckoutError("cart_changed");
      }
    }
    if (input.deliveryMethod === "delivery" && (input.displayedTariffRevision !== quote.tariff?.revision ||
        input.displayedDeliveryFee !== deliveryFee)) throw new CheckoutError("cart_changed");
    if ((input.walletKind || input.loan) && quote.subtotal + deliveryFee !== input.sheetTotal) throw new CheckoutError("cart_changed");
    if (manual && !newBank) {
      if (!id || !input.displayedPrices || quote.problems.length) throw new CheckoutError("cart_changed", quote.problems);
      await stageAttempt(tx, id, { input, quote, deliveryFee, resolvedProvider:selected?.id });
      return { attemptId: id };
    }
    let order = await insertValidatedOrder(tx, store, {...input, bankProvider:selected?.id}, quote, deliveryFee);
    if (newBank) {
      const [binding] = manual ? await tx.select({ key: schema.storeCatalogs.pairedStoreKey }).from(schema.storeCatalogs)
        .where(eq(schema.storeCatalogs.storeId, store.id)) : [];
      if (manual && !binding?.key) throw new CheckoutError("reservation_pending");
      [order] = await tx.update(orders).set({ bankStoreKey: binding?.key ?? null })
        .where(eq(orders.id, order.id)).returning();
    }
    if (id) await tx.update(schema.cardCheckoutReceipts).set({ orderId: order.id }).where(eq(schema.cardCheckoutReceipts.id, id));
    return { order };
  });
  if (outcome.attemptId) {
    const order = await finishAttempt(outcome.attemptId);
    return { order, redirectUrl: bankCard ? await startPayment(order, "card") : orderUrl(order) };
  }
  const order = outcome.order!;

  if (outcome.duplicate && !bankCard) return {order, redirectUrl:orderUrl(order)};
  if (!outcome.duplicate) await notify("order_created", order);
  const redirectUrl = online ? await startPayment(order, input.paymentMethod as OnlineMethod, undefined, opts.interaction) : orderUrl(order);
  return { order, redirectUrl };
}

/** Creates a payment attempt at the bank and returns where to send the customer. Also used for retries. */
export async function startPayment(order: Order, method: OnlineMethod, retryId?: string, interaction?:BankInteraction) {
  if (order.deliveryMethod === "delivery" && order.deliveryFee === null) throw new CheckoutError("delivery_unconfirmed");
  let pinned = order.bankProvider;
  if (!pinned) {
    // Older orders predate persisted routing. Preserve the provider of their last attempt.
    const db = await getDb();
    const [previous] = await db.select({provider:payments.provider}).from(payments).where(eq(payments.orderId,order.id))
      .orderBy(desc(payments.createdAt)).limit(1);
    pinned = previous?.provider ?? (order.khidiSyncedAt && method === "card" ? "bog-sandbox" : null);
  }
  const provider = pinned ? providerById(pinned,order.storeId) : providerFor(method,order.storeId);
  if (!provider) throw new CheckoutError("method_unavailable");
  if (externalBank(provider.id)) return beginTbcCheckout(order, provider, orderUrl(order), retryId, interaction);
  if (provider.id === "bog-sandbox") return beginBankCheckout(order, provider, orderUrl(order), retryId);
  const db = await getDb();
  const pay = await db.transaction(async tx => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
    if (current.status !== "pending_payment" || ["paid","refunded"].includes(current.paymentStatus)) return;
    const [last] = await tx.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.createdAt)).limit(1);
    if (last && (last.id !== retryId || !["failed","cancelled"].includes(last.status))) return;
    const [next] = await tx.insert(payments).values({orderId:order.id, provider:provider.id, method,
      status:"created", amount:order.total, currency:order.currency}).returning();
    await tx.update(orders).set({paymentStatus:"pending", updatedAt:new Date()}).where(eq(orders.id,order.id));
    return next;
  });
  if (!pay) return orderUrl(order);
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  try {
    const res = await provider.create({
      paymentId: pay.id, orderNumber: order.number!, amount: order.total, currency: "GEL", method, storeId: order.storeId,
      returnUrl: `${baseUrl()}${orderUrl(order)}`,
      callbackUrl: `${baseUrl()}/api/payments/${provider.id}/callback`,
      items: items.map((i) => ({ name: i.name, qty: i.quantity, unitPrice: i.unitPrice, productId: i.productId })),
    });
    await db.update(payments).set({ status: "pending", providerRef: res.providerRef, redirectUrl: res.redirectUrl,
                                    raw: (res.raw ?? null) as never, updatedAt: new Date() }).where(eq(payments.id, pay.id));
    return res.redirectUrl;
  } catch (e) {
    await db.update(payments).set({ status: "failed", raw: { error: String(e) } as never, updatedAt: new Date() })
      .where(eq(payments.id, pay.id));
    throw e;
  }
}

/** Idempotent: a bank may call back more than once. Final states are never overwritten. */
export async function applyPaymentResult(paymentId: string, outcome: PaymentOutcome, raw?: unknown, expected?: { provider: string; bankId?: string }) {
  if (outcome === "pending") return null;
  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    const [pay] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update");
    if (!pay || pay.status === "succeeded" || pay.status === "failed" || pay.status === "cancelled") return null;
    if (expected && (pay.provider !== expected.provider || (pay.providerRef && expected.bankId && pay.providerRef !== expected.bankId)))
      throw new Error("Payment reference mismatch");
    const [order] = await tx.select().from(orders).where(eq(orders.id, pay.orderId)).for("update");
    // An old bank attempt must not reopen a settled refund or initiate another stock commit.
    if (order.paymentStatus === "refunded") {
      await tx.update(payments).set({status:outcome,raw:(raw ?? pay.raw) as never,hubPending:false,updatedAt:new Date()})
        .where(eq(payments.id,pay.id));
      await tx.insert(orderEvents).values({orderId:order.id,type:"late_bank_result",actor:"payment",
        note:"დაბრუნების შემდეგ მიღებული ბანკის პასუხი · "+pay.provider+" · "+outcome+" · გადაამოწმეთ ოპერაცია."});
      return null;
    }
    await tx.update(payments).set({ status: outcome, raw: (raw ?? pay.raw) as never, updatedAt: new Date(),
      hubPending: Boolean(order.bankStoreKey && externalBank(pay.provider) && pay.holdUntil) }).where(eq(payments.id, pay.id));
    if (outcome === "succeeded") {
      const status = order.status === "pending_payment" ? "new" : order.status;
      const [o] = await tx.update(orders).set({ paymentStatus: "paid", status, updatedAt: new Date() })
        .where(eq(orders.id, order.id)).returning();
      await tx.insert(orderEvents).values({ orderId: order.id, type: "payment", fromStatus: order.status, toStatus: status,
                                            note: `გადახდა მიღებულია (${pay.provider}, ${pay.method})`, actor: "payment" });
      return { order: o, event: "payment_succeeded" as const };
    }
    const paid = order.paymentStatus === "paid";
    const [o] = await tx.update(orders).set({ paymentStatus: paid ? "paid" : "failed", updatedAt: new Date() })
      .where(eq(orders.id, order.id)).returning();
    await tx.insert(orderEvents).values({ orderId: order.id, type: "payment", note:
      outcome === "cancelled" ? "გადახდა გაუქმდა" : "გადახდა ვერ შესრულდა", actor: "payment" });
    return { order: o, event: "payment_failed" as const };
  });
  if (result?.event === "payment_succeeded" && expected?.provider === "bog-sandbox") {
    await syncShowcaseCardPayment(result.order.id).catch(() => console.error("Paired card confirmation pending", result.order.id));
  }
  if (result) await notify(result.event, result.order);
  return result?.order ?? null;
}

async function reconcileBankPayment(paymentId: string, bankId: string) {
  const found = await getPayment(paymentId);
  if (!found || found.payment.provider !== "bog-sandbox" || found.order.storeId !== getStore().id
      || found.payment.amount !== found.order.total || found.order.currency !== "GEL" || found.payment.currency !== "GEL"
      || (found.payment.providerRef && found.payment.providerRef !== bankId)) throw new Error("BOG payment reference mismatch");
  if (!["created", "pending"].includes(found.payment.status)) return null;
  const status = await readBankState(found.order.storeId, bankId, { attemptId: paymentId, total: found.order.total });
  if (status === "pending") return null;
  return applyPaymentResult(paymentId, status === "completed" ? "succeeded" : "failed", { bankStatus: status },
    { provider: "bog-sandbox", bankId });
}

/** A browser can close before returning and the bank can exhaust its callback retries. */
export async function reconcilePendingBankPayments() {
  const storeId = getStore().id;
  await pollTbcPayments();
  if (!providerById("bog-sandbox", storeId)) return;
  const db = await getDb();
  const pending = await db.select({ id: payments.id, bankId: payments.providerRef }).from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId)).where(and(eq(orders.storeId, storeId), eq(payments.provider, "bog-sandbox"),
      eq(payments.status, "pending"), isNotNull(payments.providerRef))).orderBy(asc(payments.updatedAt)).limit(4);
  await Promise.all(pending.map(async p => {
    try { await reconcileBankPayment(p.id, p.bankId!); }
    catch { console.error("BOG sandbox receipt unavailable", p.id); }
    await db.update(payments).set({ updatedAt: new Date() }).where(and(eq(payments.id, p.id), eq(payments.status, "pending")));
  }));
}

export async function handleProviderCallback(providerId: string, req: Request) {
  const storeId = getStore().id;
  const provider = providerById(providerId, storeId);
  if (!provider) return { ok: false as const, status: 404 };
  const res = await provider.resolveCallback(req);
  if (!res) return { ok: false as const, status: 400 };
  if (provider.id === "bog-sandbox") {
    if (!res.providerRef || !uuid.test(res.providerRef)) return { ok: false as const, status: 400 };
    await reconcileBankPayment(res.paymentId, res.providerRef);
  } else if (provider.id === "flitt-sandbox" || provider.id === "tbc" || provider.id === "bog") {
    const found = await getPayment(res.paymentId);
    if (!found || found.payment.provider !== provider.id) return { ok: false as const, status: 404 };
    if (provider.id === "bog" && res.providerRef && found.payment.providerRef && found.payment.providerRef !== res.providerRef) return {ok:false as const,status:400};
    if (provider.id === "bog" && res.providerRef && !found.payment.providerRef && found.payment.status === "opening") {
      const db = await getDb();
      await db.update(payments).set({providerRef:res.providerRef,status:"pending"}).where(and(eq(payments.id,found.payment.id),eq(payments.status,"opening"),isNull(payments.providerRef)));
      const fresh = await getPayment(found.payment.id);
      if (fresh) await reconcileTbcPayment(fresh.order,fresh.payment);
    } else await reconcileTbcPayment(found.order, found.payment);
  } else await applyPaymentResult(res.paymentId, res.outcome, res.raw, { provider: provider.id });
  return { ok: true as const, status: 200 };
}

function sameToken(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function loadOrder(where: ReturnType<typeof eq>) {
  const db = await getDb();
  const [order] = await db.select().from(orders).where(and(where,eq(orders.storeId,getStore().id)));
  if (!order) return null;
  const [items, pays, events] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)).orderBy(orderItems.id),
    db.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.createdAt)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(orderEvents.id),
  ]);
  return { order, items, payments: pays, events };
}

/** Customer view: the order number alone is not enough, the secret link token is required. */
export async function getOrderForCustomer(number: string, token: string | undefined, refreshBank: boolean | "strict" = true) {
  if (!token) return null;
  const data = await loadOrder(eq(orders.number, number));
  if (!data || !sameToken(data.order.accessToken, token)) return null;
  if (!refreshBank) return data;
  const attempt = data.payments[0];
  if (refreshBank === "strict" && attempt?.status === "pending" && attempt.provider !== "mock" &&
      (!attempt.providerRef || !providerById(attempt.provider,data.order.storeId))) throw new Error("Bank lookup unavailable");
  if (attempt && externalBank(attempt.provider) && (["opening", "pending"].includes(attempt.status) || attempt.hubPending)) {
    try { await reconcileTbcPayment(data.order, attempt); } catch (error) { if (refreshBank === "strict") throw error; }
    return loadOrder(eq(orders.id, data.order.id));
  }
  if (attempt?.provider === "bog-sandbox" && attempt.providerRef && ["created", "pending"].includes(attempt.status)
      && data.order.storeId === getStore().id && providerById("bog-sandbox", data.order.storeId)) {
    try { if (await reconcileBankPayment(attempt.id, attempt.providerRef)) return loadOrder(eq(orders.id, data.order.id)); }
    catch (error) { if (refreshBank === "strict") throw error; }
  }
  return data;
}

export async function getOrderDocument(orderId: string) {
  const db = await getDb();
  const [document] = await db.select().from(schema.orderDocuments).where(eq(schema.orderDocuments.orderId, orderId));
  return document?.body ?? null;
}

/** /o/<code> → full order link (used in SMS). */
export async function resolveShortCode(code: string) {
  if (!/^[0-9A-Za-z]{8}$/.test(code)) return null;
  const db = await getDb();
  const [o] = await db.select({ number: orders.number, accessToken: orders.accessToken }).from(orders).where(eq(orders.shortCode, code));
  return o ? orderUrl(o) : null;
}

export async function getPayment(paymentId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return null;
  const db = await getDb();
  const [pay] = await db.select().from(payments).where(eq(payments.id, paymentId));
  if (!pay) return null;
  const [order] = await db.select().from(orders).where(eq(orders.id, pay.orderId));
  return { payment: pay, order };
}

// ---------- admin ----------

export async function getOrderAdmin(number: string) {
  return loadOrder(eq(orders.number, number));
}

export async function listOrders(opts: { status?: string; q?: string; limit?: number } = {}) {
  const db = await getDb();
  const conds = [eq(orders.storeId, getStore().id)];
  if (opts.status) conds.push(eq(orders.status, opts.status));
  if (opts.q) {
    const like = `%${opts.q.replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(orders.number, like), ilike(orders.customerName, like), ilike(orders.customerPhone, like))!);
  }
  const rows = await db.select().from(orders).where(and(...conds)).orderBy(desc(orders.createdAt)).limit(opts.limit ?? 100);
  const counts = await db.select({ status: orders.status, n: sql<number>`count(*)::int` }).from(orders)
    .where(eq(orders.storeId, getStore().id)).groupBy(orders.status);
  return { rows, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number> };
}

export async function changeStatus(number: string, to: OrderStatus, note: string | null, actor = "admin") {
  const db = await getDb();
  const order = await db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(and(eq(orders.number,number),eq(orders.storeId,getStore().id))).for("update");
    if (!o) throw new Error("not_found");
    if (actor === "customer_checkout" && (o.status !== "pending_payment" || o.paymentStatus !== "failed")) throw new Error("bad_transition");
    if (externalBank(o.bankProvider)) {
      const [last] = await tx.select().from(payments).where(eq(payments.orderId, o.id)).orderBy(desc(payments.createdAt)).limit(1);
      if (last?.hubPending || (o.status === "pending_payment" && (to !== "cancelled" || (last && !["failed", "cancelled"].includes(last.status))))) throw new Error("bad_transition");
    }
    if (o.status === "pending_payment" && to !== "cancelled" && o.paymentStatus !== "paid") {
      const [bank] = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.orderId, o.id), eq(payments.provider, "bog-sandbox"))).limit(1);
      if (bank) throw new Error("bad_transition");
    }
    if (o.deliveryTariff || o.shipmentSnapshot) {
      if (["ready_for_pickup","shipped","completed"].includes(to) || (to==="cancelled" && ["paid","refunded"].includes(o.paymentStatus))) throw new Error("bad_transition");
      if(to==="cancelled" && o.status==="pending_payment") {
        const [open]=await tx.select({id:payments.id}).from(payments).where(and(eq(payments.orderId,o.id),
          inArray(payments.status,["created","opening","pending"]))).limit(1);
        if(open) throw new Error("bad_transition");
      }
    }
    if (!canTransition(o.status, to)) throw new Error("bad_transition");
    await checkStaffTransition(tx, o.id, to);
    const [u] = await tx.update(orders).set({ status: to, updatedAt: new Date() }).where(eq(orders.id, o.id)).returning();
    await tx.insert(orderEvents).values({ orderId: o.id, type: "status", fromStatus: o.status, toStatus: to,
                                          note: note || null, actor });
    return u;
  });
  await notify("status_changed", order);
  return order;
}

export async function addNote(number: string, note: string, actor = "admin") {
  const db = await getDb();
  const [o] = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.number,number),eq(orders.storeId,getStore().id)));
  if (!o || !note.trim()) return;
  await db.insert(orderEvents).values({ orderId: o.id, type: "note", note: note.trim().slice(0, 2000), actor });
}

// ---------- Khidi outbox (pull) ----------

export async function unsyncedOrders(limit = 50) {
  const db = await getDb();
  const rows = await db.select().from(orders)
    .where(and(eq(orders.storeId,getStore().id),isNull(orders.khidiSyncedAt), isNull(orders.bankStoreKey), inArray(orders.status, ["new", "confirmed", "ready_for_pickup", "shipped", "completed", "cancelled"])))
    .orderBy(orders.createdAt).limit(limit);
  const items = rows.length
    ? await db.select().from(orderItems).where(inArray(orderItems.orderId, rows.map((r) => r.id))) : [];
  return rows.map((row) => {
    // Staff offers and local orders may still use the legacy pull path. Keep the full
    // settlement, postcode, street, contact data and guest links at the storefront.
    if (row.deliveryTariff?.zonal) {
      const tariff = row.deliveryTariff;
      return {
        id:row.id,number:row.number,status:row.status,paymentMethod:row.paymentMethod,paymentStatus:row.paymentStatus,
        deliveryMethod:row.deliveryMethod,subtotal:row.subtotal,deliveryFee:row.deliveryFee,total:row.total,
        currency:row.currency,createdAt:row.createdAt,updatedAt:row.updatedAt,
        deliveryTariff:{revision:tariff.revision,destinationId:tariff.destination?.id,pickupId:row.pickupPoint?.id},
        items:items.filter(i=>i.orderId===row.id),
      };
    }
    const { accessToken, ...o } = row;
    void accessToken;   // never leaves the store
    return { ...o, items: items.filter((i) => i.orderId === o.id) };
  });
}

export async function markSynced(ids: string[]) {
  if (!ids.length) return 0;
  const db = await getDb();
  const res = await db.update(orders).set({ khidiSyncedAt: new Date() }).where(and(eq(orders.storeId,getStore().id),inArray(orders.id, ids))).returning({ id: orders.id });
  return res.length;
}
