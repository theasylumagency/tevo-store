import type { Order } from "@/db/schema";
import type { ShipmentSnapshot } from "@/lib/delivery/shipment";

type Refunds = NonNullable<ShipmentSnapshot["refunds"]>;

/** The original charge includes shipping. An item cancellation is not evidence of a refund. */
export function validRefundUpdate(previous: Refunds, incoming: Refunds, charge: number) {
  const byId = new Map(incoming.map(r => [r.id, r]));
  if (byId.size !== incoming.length) return false;
  if (!previous.every(old => {
    const r = byId.get(old.id);
    return r && r.revision >= old.revision && r.amount === old.amount &&
      (r.revision !== old.revision || r.state === old.state) &&
      (old.state !== "completed" || r.state === "completed");
  })) return false;
  const completed = refundedTetri(incoming);
  return Number.isSafeInteger(completed) && completed <= charge;
}

export function refundedTetri(refunds: Refunds) {
  return refunds.reduce((total, r) => r.state === "completed" ? total + r.amount : total, 0);
}

type ReceiptOrder = Pick<Order, "paymentStatus" | "paymentMethod" | "status" | "total" |
  "deliveryFee" | "deliveryMethod" | "subtotal" | "currency" | "shipmentSnapshot" | "deliveryTariff" | "khidiSyncedAt">;

/** A final shipment makes a manual receipt possible. It does not settle the order. */
export function onsiteDue(order: ReceiptOrder): number | null {
  if (order.paymentMethod !== "cash" || order.status !== "completed" || order.paymentStatus !== "unpaid" ||
      order.currency !== "GEL" || order.deliveryFee == null || order.deliveryFee < 0 ||
      order.subtotal <= 0 || order.total !== order.subtotal + order.deliveryFee) return null;
  const snapshot = order.shipmentSnapshot;
  if (snapshot || order.deliveryTariff || order.khidiSyncedAt) {
    const final = order.deliveryMethod === "pickup" ? "collected" : "delivered";
    if (snapshot?.summary !== final || !snapshot.shipments.some(s => s.status === final) || snapshot.refunds?.length ||
      snapshot.shipments.some(s => s.issue || (s.status !== final && s.status !== "cancelled")) ||
      snapshot.changes?.some(c => ["submitted","reviewing","approved","contact"].includes(c.state))) return null;
  }
  const adjustments = snapshot?.cancellations ?? [];
  if (new Set(adjustments.map(entry => entry.id)).size !== adjustments.length) return null;
  const cancelled = adjustments.reduce((sum, entry) => sum + entry.amount, 0);
  if (!Number.isSafeInteger(cancelled) || cancelled < 0 || cancelled >= order.subtotal) return null;
  return order.total - cancelled;
}

/** Presentation only. Keep the original successful payment for the transaction history. */
export function paymentLabel(order: Pick<Order, "paymentStatus" | "paymentMethod" | "status" | "total" | "shipmentSnapshot">) {
  if (order.paymentMethod === "cash" && order.status === "completed" && order.paymentStatus === "unpaid") return "awaiting_receipt";
  if (order.paymentMethod !== "cash" && order.paymentStatus === "paid") {
    const refunds = order.shipmentSnapshot?.refunds ?? [];
    if (validRefundUpdate([], refunds, order.total)) {
      const returned = refundedTetri(refunds);
      if (returned > 0) return returned === order.total ? "refunded" : "partially_refunded";
    }
  }
  return order.paymentStatus;
}
