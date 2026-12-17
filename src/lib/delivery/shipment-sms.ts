import type { Notification, Order } from "@/db/schema";
import { formatTetri } from "@/lib/money";
import type { ShipmentSnapshot } from "./shipment";

type Projection = Pick<Order, "id" | "status" | "paymentMethod" | "paymentStatus" | "shipmentSnapshot">;
type Shipment = ShipmentSnapshot["shipments"][number];
type ShipmentSms = {
  kind: "ready" | "transit" | "cancelled" | "issue" | "refund";
  dedupe: string;
  values: Record<string, string>;
  meta: NonNullable<Notification["shipmentMeta"]>;
};

const part = "შეკვეთის ნაწილი";
const whole = "შეკვეთა";
const issueReason: Record<NonNullable<Shipment["issue"]>, string> = {
  weather: "მიზეზია უამინდობა.",
  road: "გზაზე გადაადგილება გართულდა.",
  transport: "ტრანსპორტის პრობლემაა.",
  refused: "მიმღებმა ჩაბარებაზე უარი განაცხადა.",
  address: "გთხოვთ, დაგვიკავშირდეთ მისამართის დასაზუსტებლად.",
  recipient: "მიმღებს ვერ დავუკავშირდით. გთხოვთ, დაგვირეკოთ.",
  other: "დეტალები იხილეთ შეკვეთის გვერდზე.",
};
const active = (s: Shipment) => ["preparing", "ready", "transit"].includes(s.status);
const accepted = (o: Projection) => o.status !== "pending_payment" &&
  (o.paymentMethod === "cash" || o.paymentStatus === "paid" || o.paymentStatus === "refunded");

/** Compare accepted snapshots, never the individual webhook attempts or the driver's assignment. */
export function shipmentSmsEvents(order: Projection, next: ShipmentSnapshot): ShipmentSms[] {
  const before = order.shipmentSnapshot;
  const result: ShipmentSms[] = [];
  if (!accepted(order)) return result;
  for (const refund of next.refunds ?? []) {
    if (refund.state !== "completed" || before?.refunds?.some(r => r.id === refund.id && r.state === "completed")) continue;
    result.push({ kind: "refund", dedupe: refund.id, values: { amount: formatTetri(refund.amount)! },
      meta: { shipment: refund.id, revision: refund.revision, exception: false } });
  }

  // An expired unpaid reservation and a cancelled parcel are not cancelled customer orders.
  if (order.status === "cancelled") return result;
  if (next.summary === "cancelled") {
    if (before?.summary !== "cancelled") result.push({
      kind: "cancelled", dedupe: "full", values: { part: whole },
      meta: { shipment: order.id, revision: 1, exception: true }
    });
    return result;
  }
  const cancellation = next.cancellations?.find(c => !before?.cancellations?.some(old => old.id === c.id));
  if (cancellation) result.push({ kind: "cancelled", dedupe: "part:" + cancellation.id, values: { part },
    meta: { shipment: cancellation.id, revision: 1, exception: true } });
  if (["delivered", "collected"].includes(next.summary) || order.status === "completed" || order.paymentStatus === "refunded") return result;

  const previous = new Map(before?.shipments.map(s => [s.id, s]));
  const issues = new Set(before?.shipments.filter(active).map(s => s.issue));
  for (const s of next.shipments) {
    if (!active(s) || !s.issue || issues.has(s.issue)) continue;
    issues.add(s.issue);
    result.push({ kind: "issue", dedupe: s.id + ":" + s.revision,
      values: { issue: issueReason[s.issue], part: next.summary.startsWith("part_") || next.shipments.length > 1 ? part : whole },
      meta: { shipment: s.id, revision: s.revision, exception: true, status: s.status, issue: s.issue } });
  }

  // Several parcels may depart in the same poll. Only announce the whole order if all are ready or moving.
  for (const kind of ["transit", "ready"] as const) {
    // A warehouse can report ready with an unresolved issue. The buyer may
    // only travel once it clears. The same full/part key still prevents repeats.
    const changed = next.shipments.find(s => {
      const prior = previous.get(s.id);
      return s.status === kind && !s.issue && (prior?.status !== kind || (kind === "ready" && prior.issue));
    });
    if (!changed) continue;
    const full = next.summary === kind && !next.shipments.some(s => s.status === kind && s.issue);
    result.push({ kind, dedupe: full ? "full" : "part:" + changed.id, values: { part: full ? whole : part },
      meta: { shipment: full ? order.id : changed.id, revision: changed.revision, exception: false, status: kind } });
  }
  return result;
}

/** Retry only while the queued information is still correct for this order and recipient. */
export function isShipmentSmsCurrent(n: Pick<Notification, "orderId" | "recipient" | "event" | "shipmentMeta">,
                                     order: Projection & Pick<Order, "customerPhone">): boolean {
  const meta = n.shipmentMeta, current = order.shipmentSnapshot;
  if (!meta || meta.account || !current || !accepted(order) || n.orderId !== order.id || n.recipient !== order.customerPhone) return false;
  if (n.event === "sms_refund") return !!current.refunds?.some(r =>
    r.id === meta.shipment && r.state === "completed" && r.revision === meta.revision);
  const cancelled = order.status === "cancelled" || current.summary === "cancelled";
  if (n.event === "sms_cancelled") return meta.shipment === order.id
    ? cancelled : !cancelled && !!current.cancellations?.some(c => c.id === meta.shipment);
  if (cancelled || order.status === "completed" || order.paymentStatus === "refunded" || ["delivered", "collected"].includes(current.summary)) return false;
  if (n.event === "sms_issue") return !!meta.issue && current.shipments.some(s => active(s) && s.issue === meta.issue);
  if (n.event !== "sms_transit" && n.event !== "sms_ready") return false;
  const kind = n.event === "sms_transit" ? "transit" : "ready";
  const full = current.summary === kind && !current.shipments.some(s => s.status === kind && s.issue);
  if (meta.shipment === order.id) return full && current.shipments.some(s => s.status === kind);
  return !full && current.shipments.some(s => s.id === meta.shipment && s.status === kind && !s.issue);
}
