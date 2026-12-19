import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getStore } from "@/config/store";
import { getDb, schema } from "@/db";
import type { Tx } from "@/lib/catalog/lock";
import { unseal } from "@/lib/khidi/credentials";
import { notify } from "@/lib/notify";
import { captureConditions, insertValidatedOrder } from "./persist";
import type { CheckoutInput } from "./service";
import type { Quote } from "./quote";
import type { OrderStatus } from "./status";

const { showcaseCheckouts: attempts, orders, orderEvents, payments, khidiConnections } = schema;
type Attempt = typeof attempts.$inferSelect;
type Input = CheckoutInput & { termsVersion: string };
export type FrozenCheckout = { input: Input; quote: Quote; deliveryFee: number; resolvedProvider?:string; conditions?: string | null };
export class ReservationFailure extends Error {
  constructor(readonly reason: "declined" | "pending" | "changed" | "staff") { super(reason); }
}

async function connection(tx: Tx, storeId: string) {
  const [row] = await tx.select({ active: khidiConnections.active }).from(khidiConnections)
    .where(eq(khidiConnections.storeId, storeId)).for("share");
  if (!row?.active || !/^[a-z0-9-]{2,64}$/.test(row.active.storeKey)) throw new ReservationFailure("pending");
  return row.active;
}

export function checkoutFingerprint(input: Input) {
  return createHash("sha256").update(JSON.stringify([...(input.bankProvider ? [input.bankProvider] : []), ...(input.walletKind ? [input.walletKind,input.walletBank,input.sheetTotal] : []), ...(input.loan ? [input.loan.month,input.loan.type,input.sheetTotal] : []), input.name, input.phone, input.email ?? "",
    ...(input.pickupId ? [input.pickupId] : []), ...(input.deliveryMethod==="delivery" && input.displayedTariffRevision!==undefined ? [input.displayedTariffRevision,input.displayedDeliveryFee] : []),
    ...(input.destinationId ? [input.destinationId,input.postalCode ?? ""] : []),
    input.deliveryMethod, input.region ?? "", input.city ?? "", input.address ?? "", input.comment ?? "",
    input.paymentMethod, input.termsVersion, input.items.map(i => [i.productId, i.qty]).sort(),
    Object.entries(input.displayedPrices ?? {}).sort()])).digest("hex");
}

export async function existingAttempt(tx: Tx, id: string, input: Input) {
  const [previous] = await tx.select().from(attempts).where(eq(attempts.id, id));
  if (previous && (previous.storeId !== getStore().id || previous.fingerprint !== checkoutFingerprint(input)))
    throw new ReservationFailure("changed");
  return previous;
}

export async function stageAttempt(tx: Tx, id: string, payload: FrozenCheckout) {
  const storeId = getStore().id;
  const active = await connection(tx, storeId);
  const [catalog] = await tx.select({ key: schema.storeCatalogs.pairedStoreKey }).from(schema.storeCatalogs)
    .where(eq(schema.storeCatalogs.storeId, storeId)).for("share");
  if (catalog?.key !== active.storeKey) throw new ReservationFailure("pending");
  const conditions = await captureConditions(tx, getStore(), payload.input.termsVersion, { localPickup: false });
  await tx.insert(attempts).values({ id, storeId, storeKey: active.storeKey, fingerprint: checkoutFingerprint(payload.input),
    state: "pending", confirmBy: new Date(Date.now() + 15 * 60_000), payload: { ...payload, conditions } }).onConflictDoNothing();
  await existingAttempt(tx, id, payload.input);
}

const statusSchema = z.object({status: z.enum(["REQUESTED","PICKING","PICKED","ACTION_REQUIRED","CANCELLED","HANDED_OVER"])});
const receiptSchema = z.object({status: z.literal("REQUESTED"), fulfillmentRequestId: z.uuid(),
  paymentMethod: z.string().optional(), expiresAt: z.iso.datetime().optional()});
const capturedSchema = z.object({ fulfillmentRequestId: z.uuid(), reservationId: z.uuid(), paymentId: z.uuid(),
  paymentStatus: z.literal("paid"), reservationStatus: z.literal("COMMITTED") });
const closedHold = z.object({ code: z.literal("CARD_HOLD_CLOSED") });
export async function showcaseCommand(tx: Tx, attempt: Pick<Attempt, "storeId" | "storeKey" | "hubKey">, body: Record<string, unknown>) {
  const active = await connection(tx, attempt.storeId);
  if (active.storeKey !== attempt.storeKey) throw new ReservationFailure("pending");
  const token = unseal(active.sealedBearer, attempt.storeId, active.id + ":bearer");
  const res = await fetch("https://api.khidi.app/api/v1/storefront/" + active.storeKey + "/showcase", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "Idempotency-Key": attempt.hubKey },
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000), body: JSON.stringify(body)
  });
  const answer: unknown = await res.json();
  if (res.status === 409 && body.action === "reserve" && z.object({error: z.literal("PRECONDITION_FAILED")}).safeParse(answer).success)
    throw new ReservationFailure("declined");
  if (res.status === 409 && body.action === "card_paid" && closedHold.safeParse(answer).success) return answer;
  if (!res.ok) throw new ReservationFailure("pending");
  return answer;
}

export async function finishAttempt(id: string) {
  const db = await getDb();
  const result = await db.transaction(async tx => {
    const [a] = await tx.select().from(attempts).where(and(eq(attempts.id, id), eq(attempts.storeId, getStore().id))).for("update");
    if (!a || a.state === "declined") return null;
    if (a.orderId) {
      const [order] = await tx.select().from(orders).where(eq(orders.id, a.orderId));
      return { order, created: false };
    }
    const frozen = a.payload!;
    let fulfillmentId: string;
    let confirmBy = a.confirmBy;
    try {
      const receipt = receiptSchema.parse(await showcaseCommand(tx, a, { action: "reserve", delivery: frozen.input.deliveryMethod,
        ...(frozen.quote.tariff ? {tariff:{revision:frozen.quote.tariff.revision,feeMinor:frozen.deliveryFee,
          pickupId:frozen.input.pickupId,destinationId:frozen.quote.tariff.destination?.id}} : {}),
        ...(a.paymentDeclared ? { payment: frozen.input.paymentMethod } : {}), confirmBy: a.confirmBy.toISOString(), items: frozen.quote.lines.map(line => ({
          productId: line.productId, quantity: line.qty, unitPrice: line.unitPrice })) }));
      if (a.paymentDeclared && frozen.input.paymentMethod === "card") {
        if (receipt.paymentMethod !== "CARD" || !receipt.expiresAt) throw new ReservationFailure("pending");
        confirmBy = new Date(Math.min(confirmBy.getTime(), Date.parse(receipt.expiresAt)));
      }
      fulfillmentId = receipt.fulfillmentRequestId;
      const current = statusSchema.parse(await showcaseCommand(tx, a, { action: "status", fulfillmentRequestId: fulfillmentId }));
      if (current.status === "CANCELLED") throw new ReservationFailure("declined");
    } catch (error) {
      if (!(error instanceof ReservationFailure && error.reason === "declined")) throw new ReservationFailure("pending");
      await tx.update(attempts).set({ state: "declined", payload: null, checkedAt: new Date() }).where(eq(attempts.id, id));
      return null;
    }
    const order = await insertValidatedOrder(tx, getStore(), {...frozen.input,bankProvider:frozen.resolvedProvider ?? frozen.input.bankProvider}, frozen.quote, frozen.deliveryFee,
      "ონლაინ მარაგი დაჯავშნილია. ხიდის შეკვეთა " + a.hubKey, frozen.conditions ?? null);
    await tx.update(orders).set({ khidiSyncedAt: new Date() }).where(eq(orders.id, order.id));
    await tx.update(attempts).set({ state: "accepted", orderId: order.id, fulfillmentId, confirmBy, payload: null,
      checkedAt: new Date() }).where(eq(attempts.id, id));
    return { order, created: true };
  });
  if (!result) throw new ReservationFailure("declined");
  if (result.created) await notify("order_created", result.order);
  return result.order;
}

async function fulfillment(tx: Tx, a: Attempt) {
  return statusSchema.parse(await showcaseCommand(tx, a, { action: "status", fulfillmentRequestId: a.fulfillmentId })).status;
}

/** Bound the bank session to the existing Khidi reservation, including on payment retries. */
export async function bankHoldMinutes(tx: Tx, orderId: string) {
  const [hold] = await tx.select().from(attempts).where(eq(attempts.orderId, orderId));
  if (!hold) return undefined;
  const minutes = Math.floor((hold.confirmBy.getTime() - Date.now()) / 60_000);
  if (minutes < 2 || await fulfillment(tx, hold) === "CANCELLED") return 0;
  return Math.min(minutes, 15);
}

export async function checkStaffTransition(tx: Tx, orderId: string, to: OrderStatus) {
  const [a] = await tx.select().from(attempts).where(eq(attempts.orderId, orderId));
  if (!a) return;
  const state = await fulfillment(tx, a);
  if (to === "cancelled") {
    if (state !== "CANCELLED") {
      if (state === "HANDED_OVER") throw new ReservationFailure("staff");
      const response = statusSchema.parse(await showcaseCommand(tx, a, { action: "cancel", fulfillmentRequestId: a.fulfillmentId }));
      if (response.status !== "CANCELLED") throw new ReservationFailure("staff");
    }
  } else if (state === "CANCELLED" || (["shipped", "completed"].includes(to) && state !== "HANDED_OVER")
    || (to === "ready_for_pickup" && !["PICKED","HANDED_OVER"].includes(state))) throw new ReservationFailure("staff");
}

// Only a settled, bank-verified BOG receipt is evidence for a paired reservation.
function bankCapture() {
  return and(eq(payments.provider, "bog-sandbox"), eq(payments.method, "card"), eq(payments.status, "succeeded"),
    eq(payments.currency, "GEL"), eq(payments.amount, orders.total), sql`${payments.raw}->>'bankStatus' = 'completed'`);
}
function paidCard() {
  return and(eq(orders.storeId, getStore().id), eq(orders.paymentMethod, "card"), eq(orders.paymentStatus, "paid"),
    eq(orders.currency, "GEL"), eq(attempts.storeId, orders.storeId), eq(attempts.state, "accepted"), isNull(attempts.cardSyncState));
}

export async function syncShowcaseCardPayment(orderId: string) {
  const db = await getDb();
  await db.transaction(async tx => {
    // Use the same order -> checkout lock order as staff cancellation and the reconciliation worker.
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId),eq(orders.storeId,getStore().id))).for("update");
    if (!order || order.paymentStatus !== "paid") return;
    const [row] = await tx.select({ attempt: attempts, paymentId: payments.id }).from(attempts)
      .innerJoin(orders, eq(orders.id, attempts.orderId)).innerJoin(payments, eq(payments.orderId, orders.id))
      .where(and(eq(orders.id, orderId), paidCard(), bankCapture())).orderBy(asc(payments.createdAt), asc(payments.id)).limit(1)
      .for("update", { of: attempts });
    if (!row) return;
    const { attempt, paymentId } = row;
    let state: "paid" | "review" = "review";
    if (order.status !== "cancelled" && attempt.fulfillmentId && order.deliveryFee !== null) {
      try {
        const answer = await showcaseCommand(tx, attempt, { action: "card_paid", fulfillmentRequestId: attempt.fulfillmentId,
          paymentId, currency: order.currency, amount: order.total, deliveryFee: order.deliveryFee });
        if (!closedHold.safeParse(answer).success) {
          const receipt = capturedSchema.parse(answer);
          if (receipt.fulfillmentRequestId !== attempt.fulfillmentId || receipt.paymentId !== paymentId)
            throw new ReservationFailure("pending");
          state = "paid";
        }
      } catch {
        await tx.update(attempts).set({ cardSyncTriedAt: new Date() }).where(eq(attempts.id, attempt.id));
        return;
      }
    }
    await tx.update(attempts).set({ cardSyncState: state, cardSyncTriedAt: new Date() }).where(eq(attempts.id, attempt.id));
    await tx.insert(orderEvents).values({ orderId, actor: "system", type: "note", note: state === "paid"
      ? "ხიდმა იმავე ჯავშანზე ბარათით გადახდა დაადასტურა."
      : "ბარათით გადახდა მიღებულია. ხიდში შესაბამისი ჯავშანი გადასამოწმებელია." });
  });
}

/** Includes earlier paid orders. A lost acknowledgement retries the identical checkout key and receipt. */
export async function reconcileShowcaseCardPayments() {
  const db = await getDb();
  const due = await db.select({ id: orders.id }).from(attempts).innerJoin(orders, eq(orders.id, attempts.orderId))
    .where(and(paidCard(), sql`exists (select 1 from ${payments} where ${payments.orderId} = ${orders.id} and ${bankCapture()})`))
    .orderBy(sql`${attempts.cardSyncTriedAt} asc nulls first`, asc(orders.createdAt)).limit(8);
  for (const { id } of due) await syncShowcaseCardPayment(id);
}

/** Finish interrupted checkouts and reconcile expirations or staff cancellations in the same store. */
export async function reconcileShowcase() {
  const db = await getDb(), storeId = getStore().id;
  await reconcileShowcaseCardPayments();
  const pending = await db.select({id: attempts.id}).from(attempts)
    .where(and(eq(attempts.storeId, storeId), eq(attempts.state, "pending"))).orderBy(asc(attempts.checkedAt)).limit(8);
  for (const a of pending) {
    try { await finishAttempt(a.id); } catch { await db.update(attempts).set({checkedAt:new Date()}).where(eq(attempts.id,a.id)); }
  }
  const open = await db.select({ id: orders.id }).from(orders).innerJoin(attempts, eq(attempts.orderId, orders.id))
    .where(and(eq(orders.storeId, storeId), inArray(orders.status, ["pending_payment", "new", "confirmed", "ready_for_pickup", "shipped"])))
    .orderBy(asc(attempts.checkedAt)).limit(8);
  for (const { id } of open) {
    try {
      const cancelled = await db.transaction(async tx => {
        const [order] = await tx.select().from(orders).where(eq(orders.id, id)).for("update");
        if (["cancelled","completed"].includes(order.status)) return;
        const [a] = await tx.select().from(attempts).where(eq(attempts.orderId, id));
        const status = await fulfillment(tx, a);
        await tx.update(attempts).set({checkedAt:new Date()}).where(eq(attempts.id, a.id));
        if (status !== "CANCELLED") return;
        const [updated] = await tx.update(orders).set({ status: "cancelled", updatedAt: new Date() }).where(eq(orders.id, id)).returning();
        await tx.insert(orderEvents).values({orderId: id, type: "status", fromStatus: order.status, toStatus: "cancelled",
          actor: "system", note: "ჯავშანი ხიდში გაუქმდა ან მისი ვადა ამოიწურა."});
        return updated;
      });
      if (cancelled) await notify("status_changed", cancelled);
    } catch { await db.update(attempts).set({checkedAt:sql`now()`}).where(eq(attempts.orderId,id)); }
  }
}

/** The browser's unguessable receipt never leaves this store. */
export async function checkoutReceipt(id: string) {
  const db = await getDb();
  const [row] = await db.select({state:attempts.state, number: orders.number, token: orders.accessToken})
    .from(attempts).leftJoin(orders, eq(orders.id, attempts.orderId))
    .where(and(eq(attempts.id, id), eq(attempts.storeId, getStore().id)));
  const order = row?.number && row.token ? {number:row.number, accessToken:row.token} : null;
  return {state:row?.state ?? "missing", order, url:order ? "/order/" + order.number + "?t=" + order.accessToken : null};
}

export async function expireDueShowcaseHolds() {
  const db = await getDb(), storeId = getStore().id;
  await db.transaction(async tx => {
    const [catalog] = await tx.select({key:schema.storeCatalogs.pairedStoreKey}).from(schema.storeCatalogs)
      .where(and(eq(schema.storeCatalogs.storeId, storeId),
        sql`${schema.storeCatalogs.source}->'source'->>'orders' = 'staff_reservation'`));
    if (catalog?.key) await showcaseCommand(tx, {storeId, storeKey:catalog.key, hubKey:randomUUID()}, {action:"expire_due"});
  });
}
