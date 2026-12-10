import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { checkoutReceipt } from "./showcase";
import { getOrderForCustomer, orderUrl } from "./service";

export type CheckoutRecovery =
  | { state: "missing" | "pending" | "declined"; url?: undefined }
  | { state: "awaiting"; url: string }
  | { state: "failed"; url: string; number: string }
  | { state: "settled"; url: string; items: {productId: string; qty: number}[] };

/** The unguessable checkout key is the guest's receipt. All lookups are scoped to this store. */
export async function recoverCheckout(id: string): Promise<CheckoutRecovery> {
  const db = await getDb();
  const reservation = await checkoutReceipt(id);
  if (reservation.state === "declined") return {state:"declined"};
  if (reservation.state === "pending") return {state:"pending"};
  let reference = reservation.order;
  if (!reference) {
    const {cardCheckoutReceipts: receipts, orders} = schema;
    const [row] = await db.select({number:orders.number, accessToken:orders.accessToken}).from(receipts)
      .innerJoin(orders, eq(orders.id, receipts.orderId))
      .where(and(eq(receipts.id,id), eq(receipts.storeId,getStore().id), eq(orders.storeId,getStore().id)));
    if (!row?.number) return {state:"missing"};
    reference = {number:row.number, accessToken:row.accessToken};
  }
  const url = orderUrl(reference);
  const data = await getOrderForCustomer(reference.number, reference.accessToken);
  if (!data) return {state:"pending"};
  const {order, items, payments} = data;
  const paid = order.paymentStatus === "paid" || (order.paymentStatus === "refunded" && payments.some(p => p.status === "succeeded"));
  if (paid || (order.paymentMethod === "cash" && order.status !== "cancelled")) {
    return {state:"settled", url, items:items.map(i => ({productId:i.productId, qty:i.quantity}))};
  }
  const open = payments.some(p => !["failed","cancelled","succeeded"].includes(p.status));
  if (order.status === "cancelled" && !open) return {state:"declined"};
  if (order.paymentStatus === "failed" && !open) return {state:"failed",url,number:reference.number};
  return {state:"awaiting",url};
}
