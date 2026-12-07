import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Order } from "@/db/schema";
import type { Tx } from "@/lib/catalog/lock";
import type { PaymentProvider } from "@/lib/payments/types";
import { siteUrl } from "@/lib/site";
import { checkoutFingerprint, ReservationFailure, bankHoldMinutes } from "./showcase";
import type { CheckoutInput } from "./service";

const { cardCheckoutReceipts: receipts, orders, orderItems, payments } = schema;

export async function lockCardCheckout(tx: Tx, key: string, storeId: string, input: CheckoutInput & { termsVersion: string }) {
  const fingerprint = checkoutFingerprint(input);
  await tx.insert(receipts).values({ id: key, storeId, fingerprint }).onConflictDoNothing();
  const [receipt] = await tx.select().from(receipts).where(eq(receipts.id, key)).for("update");
  if (receipt.storeId !== storeId || receipt.fingerprint !== fingerprint) throw new ReservationFailure("changed");
  if (!receipt.orderId) return null;
  const [order] = await tx.select().from(orders).where(eq(orders.id, receipt.orderId));
  return order;
}

/** Persist the idempotency key before the first bank call, including when the HTTP response is lost. */
export async function beginBankCheckout(order: Order, provider: PaymentProvider, localUrl: string, retryId?: string) {
  const db = await getDb();
  const prepared = await db.transaction(async tx => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
    if (!current || current.status !== "pending_payment" || current.paymentStatus === "paid") return null;
    const [last] = await tx.select().from(payments).where(eq(payments.orderId, current.id)).orderBy(desc(payments.createdAt)).limit(1);
    if (last && (last.provider !== provider.id || last.status === "succeeded")) return null;
    const reusable = last && (last.status === "created" || last.status === "pending");
    if (last && !reusable && last.id !== retryId) return null;
    const ttl = await bankHoldMinutes(tx, current.id);
    if (ttl === 0) return { blocked: true as const };
    if (reusable) {
      const original = last.raw as { ttl?: number } | null;
      return { payment: last, ttl: original?.ttl };
    }
    const [payment] = await tx.insert(payments).values({ orderId: current.id, provider: provider.id, method: "card",
      status: "created", amount: current.total, currency: current.currency, raw: ttl ? { ttl } : null }).returning();
    await tx.update(orders).set({ paymentStatus: "pending", updatedAt: new Date() }).where(eq(orders.id, current.id));
    return { payment, ttl };
  });
  if (!prepared) return localUrl;
  if (prepared.blocked) return localUrl + "&payment_blocked=stock";
  const { payment, ttl } = prepared;
  if (payment.redirectUrl) return payment.redirectUrl;
  const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  try {
    const result = await provider.create({ paymentId: payment.id, orderNumber: order.number!, amount: payment.amount, currency: "GEL",
      method: "card", storeId: order.storeId, ttl, deliveryFee: order.deliveryFee ?? 0, returnUrl: siteUrl() + localUrl,
      callbackUrl: siteUrl() + "/api/payments/" + provider.id + "/callback",
      items: lines.map(i => ({ name: i.name, productId: i.productId, qty: i.quantity, unitPrice: i.unitPrice })) });
    const [saved] = await db.update(payments).set({ status: "pending", providerRef: result.providerRef,
      redirectUrl: result.redirectUrl, updatedAt: new Date() }).where(and(eq(payments.id, payment.id),
        eq(payments.status, "created"))).returning();
    if (saved) return result.redirectUrl;
    const [current] = await db.select().from(payments).where(eq(payments.id, payment.id));
    return current?.status === "pending" && current.redirectUrl ? current.redirectUrl : localUrl;
  } catch {
    // The bank may already have the request. A retry uses the committed attempt ID.
    return localUrl;
  }
}
