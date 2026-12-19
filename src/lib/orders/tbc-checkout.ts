import "server-only";
import { z } from "zod";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Order } from "@/db/schema";
import { getStore } from "@/config/store";
import type { Tx } from "@/lib/catalog/lock";
import { siteUrl } from "@/lib/site";
import { bogState } from "@/lib/payments/bog-live";
import { flittMerchant, flittState } from "@/lib/payments/flitt";
import { decideInstallment, installmentState } from "@/lib/payments/tbc-installments";
import { externalBank, installmentSimulationEnabled } from "@/lib/payments/providers";
import type { PaymentOutcome, PaymentProvider, WalletInput, CreatePaymentResult } from "@/lib/payments/types";
import { ReservationFailure, showcaseCommand } from "./showcase";
import { applyPaymentResult } from "./service";

const { orders, orderItems, payments, showcaseCheckouts } = schema;
type Payment = typeof payments.$inferSelect;
const terminal = ["succeeded", "failed", "cancelled"];

async function command(tx: Tx, order: Order, attempt: Payment, body: Record<string, unknown>) {
  const response = await showcaseCommand(tx, { storeId: order.storeId, storeKey: order.bankStoreKey!, hubKey: attempt.id }, body);
  return z.object({ status: z.string(), expiresAt: z.iso.datetime().optional(), fulfillmentRequestId: z.uuid().optional() }).parse(response);
}

export type BankInteraction = {wallet:WalletInput; ready:(paymentId:string, result:CreatePaymentResult) => void};

export async function beginTbcCheckout(order: Order, provider: PaymentProvider, localUrl: string, retryId?: string, interaction?:BankInteraction) {
  const db = await getDb();
  const attempt = await db.transaction(async tx => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, order.id)).for("update");
    if (current.status !== "pending_payment" || ["paid","refunded"].includes(current.paymentStatus) || current.bankProvider !== provider.id) return;
    const [last] = await tx.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.createdAt)).limit(1);
    if (last && !terminal.includes(last.status)) return last;
    if (last && (last.hubPending || last.id !== retryId || last.status === "succeeded")) return;
    const [next] = await tx.insert(payments).values({ orderId: order.id, method: order.paymentMethod,
      raw: interaction ? {wallet:interaction.wallet.kind} : null, provider: provider.id, amount: order.total, currency: "GEL", status: "created" }).returning();
    await tx.update(orders).set({ paymentStatus: "pending" }).where(eq(orders.id, order.id));
    return next;
  });
  if (!attempt) return localUrl;
  const redirect = (url: string) => ["bog","tbc","flitt-sandbox"].includes(provider.id) ? url : localUrl;
  if (attempt.redirectUrl) return redirect(attempt.redirectUrl);
  if (attempt.status !== "created") return localUrl;

  const lines = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  // Claim once before opening a remote session. TBC has no documented create idempotency.
  const claimed = await db.transaction(async tx => {
    const [pay] = await tx.select().from(payments).where(eq(payments.id, attempt.id)).for("update");
    if (pay.status !== "created") return;
    let holdUntil: Date | null = null;
    if (order.bankStoreKey) {
      try {
        const result = await command(tx, order, pay, { action: "reserve", orderNumber: order.number,
          ...(order.deliveryTariff ? {tariff:{revision:order.deliveryTariff.revision,feeMinor:order.deliveryFee,
            pickupId:order.pickupPoint?.id,destinationId:order.deliveryTariff.destination?.id}} : {}),
          onlinePayment: order.paymentMethod === "card" ? "CARD" : "BANK_INSTALLMENT", delivery: order.deliveryMethod,
          confirmBy: new Date(pay.createdAt.getTime() + 15 * 60000).toISOString(),
          items: lines.map(l => ({ productId: l.productId, quantity: l.quantity, unitPrice: l.unitPrice })) });
        if (result.status !== "RESERVED" || !result.expiresAt) throw new Error("Invalid reservation");
        holdUntil = new Date(result.expiresAt);
      } catch (error) {
        if (!(error instanceof ReservationFailure && error.reason === "declined")) throw error;
        await tx.update(payments).set({ status: "failed" }).where(eq(payments.id, pay.id));
        await tx.update(orders).set({ paymentStatus: "failed" }).where(eq(orders.id, order.id));
        return;
      }
    }
    const [row] = await tx.update(payments).set({ holdUntil, status: "opening", updatedAt: new Date() })
      .where(eq(payments.id, pay.id)).returning();
    return row;
  });
  if (!claimed) return localUrl;
  try {
    const ttl = claimed.holdUntil ? Math.floor((claimed.holdUntil.getTime() - Date.now()) / 60000) - 1 : 15;
    if (ttl < 1) {
      // This path exits before contacting the bank.
      await applyPaymentResult(claimed.id,"failed",undefined,{provider:claimed.provider});
      await synchronize(order,claimed);
      return localUrl;
    }
    const result = await provider.create({ paymentId: attempt.id, orderNumber: order.number!, amount: order.total,
      currency: "GEL", method: order.paymentMethod === "card" ? "card" : "installment", storeId: order.storeId,
      ttl, wallet:interaction?.wallet, loan:order.installmentTerms ?? undefined, deliveryFee: order.deliveryFee ?? 0, returnUrl: siteUrl() + localUrl,
      callbackUrl: siteUrl() + "/api/payments/" + provider.id + "/callback",
      items: lines.map(l => ({ name: l.name, qty: l.quantity, unitPrice: l.unitPrice, productId: l.productId })) });
    const saved = await db.update(payments).set({ providerRef: result.providerRef, redirectUrl: result.redirectUrl,
      status: "pending", updatedAt: new Date() }).where(and(eq(payments.id, attempt.id), eq(payments.status, "opening"))).returning({ id: payments.id });
    if (saved.length) interaction?.ready(attempt.id,result);
    return saved.length ? redirect(result.redirectUrl) : localUrl;
  } catch {
    // Keep an unanswered create attached to this attempt until it can be reconciled.
    return localUrl;
  }
}

async function synchronize(order: Order, payment: Payment) {
  if (!order.bankStoreKey) return;
  const db = await getDb();
  await db.transaction(async tx => {
    const [pay] = await tx.select().from(payments).where(eq(payments.id, payment.id)).for("update");
    if (!pay.hubPending) return;
    const success = pay.status === "succeeded";
    const result = await command(tx, order, pay, { action: success ? "bank_commit" : "bank_release" });
    if (success) {
      if (result.status !== "REQUESTED" || !result.fulfillmentRequestId) throw new Error("Missing fulfillment");
      await tx.insert(showcaseCheckouts).values({ id: pay.id, hubKey: pay.id, storeId: order.storeId, storeKey: order.bankStoreKey!,
        fingerprint: pay.id, state: "accepted", orderId: order.id, fulfillmentId: result.fulfillmentRequestId, confirmBy: pay.holdUntil! });
      await tx.update(orders).set({ khidiSyncedAt: new Date() }).where(eq(orders.id, order.id));
    } else if (!["RELEASED", "EXPIRED"].includes(result.status)) throw new Error("Hold was not released");
    await tx.update(payments).set({ hubPending: false, updatedAt: new Date() }).where(eq(payments.id, pay.id));
  });
}

export async function reconcileTbcPayment(order: Order, pay: Payment) {
  if (!externalBank(pay.provider) || order.bankProvider !== pay.provider || pay.amount !== order.total ||
    pay.orderId !== order.id || pay.currency !== "GEL" || order.currency !== "GEL" || order.storeId !== getStore().id) throw new Error("Payment mismatch");
  if (terminal.includes(pay.status)) {
    if (pay.hubPending) await synchronize(order, pay);
    return;
  }
  let outcome: PaymentOutcome = "pending";
  if (pay.status === "opening" && !pay.redirectUrl) {
    if (Date.now() - pay.createdAt.getTime() < 120000) return;
    // A timeout is not a bank decision. Flitt accepts the original merchant attempt ID.
    // Other remote adapters need the bank reference (e.g. BOG's signed callback).
    if (pay.provider === "flitt-sandbox" || pay.provider === "tbc") {
      const merchant = flittMerchant(order.storeId,pay.provider === "tbc");
      if (!merchant) return;
      outcome = await flittState(pay.id,order.total,merchant);
    } else if (pay.provider === "installment-simulation") outcome = "failed";
    else return;
  } else if (pay.status !== "pending" || !pay.providerRef) return;
  else if (pay.provider === "bog") {
    const wallet = pay.raw as {wallet?:string;abandoned?:boolean;submitted?:boolean} | null;
    outcome = wallet?.wallet === "applePay" && wallet.abandoned && !wallet.submitted ? "cancelled" :
      await bogState(order.storeId,pay.providerRef,pay.id,order.total);
  }
  else if (pay.provider === "flitt-sandbox" || pay.provider === "tbc") {
    const merchant = flittMerchant(order.storeId,pay.provider === "tbc");
    if (!merchant) return;
    outcome = await flittState(pay.id,order.total,merchant);
  }
  else if (pay.provider === "installment-simulation") {
    const decision = z.object({ outcome: z.enum(["succeeded", "failed", "cancelled"]) }).safeParse(pay.raw);
    const deadline = pay.holdUntil ?? new Date(pay.createdAt.getTime() + 3 * 86400000);
    outcome = decision.success ? decision.data.outcome : deadline.getTime() <= Date.now() ? "cancelled" : "pending";
  } else {
    const status = await installmentState(order.storeId, pay.providerRef, order.total, pay.provider === "tbc-installment");
    if (status === 5) {
      const available = !order.bankStoreKey || await (await getDb()).transaction(async tx => {
        const hold = await command(tx, order, pay, { action: "bank_status" });
        return hold.status === "RESERVED" && Date.parse(hold.expiresAt ?? "") > Date.now() + 60000;
      });
      await decideInstallment(order.storeId, pay.providerRef, available && order.status === "pending_payment" ? "confirm" : "cancel", pay.provider === "tbc-installment");
    }
    outcome = status === 8 ? "succeeded" : status === 6 ? "failed" : [3, 4, 7].includes(status) ? "cancelled" : "pending";
  }
  if (outcome === "pending") return;
  await applyPaymentResult(pay.id, outcome, undefined, { provider: pay.provider });
  await synchronize(order, pay);
}

/** A local QA decision can only affect a specifically simulated attempt. */
export async function recordInstallmentSimulation(order: Order, pay: Payment, outcome: "succeeded" | "failed" | "cancelled", actor: string) {
  if (order.storeId !== getStore().id || !installmentSimulationEnabled(order.storeId) || order.bankProvider !== "installment-simulation"
    || order.status !== "pending_payment" || ["paid","refunded"].includes(order.paymentStatus) || pay.provider !== order.bankProvider
    || pay.orderId !== order.id || pay.providerRef !== pay.id || pay.status !== "pending") return;
  const db = await getDb();
  if (outcome === "succeeded" && order.bankStoreKey) {
    const hold = await db.transaction(tx => command(tx, order, pay, { action: "bank_status" }));
    if (hold.status !== "RESERVED" || Date.parse(hold.expiresAt ?? "") <= Date.now()) outcome = "cancelled";
  }
  const [updated] = await db.update(payments).set({raw: {outcome, actor}, updatedAt: new Date()})
    .where(and(eq(payments.id, pay.id), eq(payments.status, "pending"), isNull(payments.raw))).returning();
  if (updated) await reconcileTbcPayment(order, updated);
}

export async function cancelCustomerInstallment(order: Order, pay: Payment) {
  if (pay.provider === "installment-simulation") return recordInstallmentSimulation(order, pay, "cancelled", "customer");
  if (order.storeId !== getStore().id || order.status !== "pending_payment" || ["paid","refunded"].includes(order.paymentStatus)
    || pay.orderId !== order.id || !["tbc-installment-sandbox","tbc-installment"].includes(pay.provider) || pay.status !== "pending" || !pay.providerRef) return;
  const status = await installmentState(order.storeId, pay.providerRef, order.total, pay.provider === "tbc-installment");
  if ([0, 1, 2, 5, 10, 11].includes(status)) await decideInstallment(order.storeId, pay.providerRef, "cancel", pay.provider === "tbc-installment");
  await reconcileTbcPayment(order, pay);
}

export async function pollTbcPayments() {
  const db = await getDb();
  const rows = await db.select({ order: orders, pay: payments }).from(payments).innerJoin(orders, eq(payments.orderId, orders.id))
    .where(and(eq(orders.storeId, getStore().id), inArray(payments.provider, ["bog","tbc","tbc-installment","flitt-sandbox", "tbc-installment-sandbox", "installment-simulation"]),
      or(eq(payments.hubPending, true), inArray(payments.status, ["opening", "pending"]))))
    .orderBy(asc(payments.updatedAt)).limit(16);
  for (const { order, pay } of rows) {
    try { await reconcileTbcPayment(order, pay); }
    catch { console.error("Bank reconciliation pending", order.number, pay.id); }
    await db.update(payments).set({ updatedAt: new Date() }).where(eq(payments.id, pay.id));
  }
}
