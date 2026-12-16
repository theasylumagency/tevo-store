import type { Order, OrderItem } from "@/db/schema";

const zone = "Asia/Tbilisi";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const hourKey = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "numeric", hourCycle: "h23" });
const label = new Intl.DateTimeFormat("ka-GE", { timeZone: zone, day: "numeric", month: "long", year: "numeric" });
export const localDay = (now = new Date()) => dayKey.format(now);
export const dayLabel = (day: string) => label.format(new Date(day));
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export function reminderHours(now: Date) {
  const hour = Number(hourKey.format(now));
  return hour >= 10 && hour < 18;
}

export const scheduleLabels = {
  date: "მიწოდების დღე",
  service: "ტექნიკური მომსახურება",
  warranty: "გარანტიის ვადის გასვლა",
};
export type ScheduleKind = keyof typeof scheduleLabels;

export function validScheduleDay(day: string, kind: ScheduleKind, today = localDay()) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && addDays(day, 0) === day
    && (kind === "date" ? day >= today : day > today);
}

export function deliveryEligible(order: Order) {
  return order.deliveryMethod === "delivery" && ["new","confirmed","shipped"].includes(order.status)
    && order.paymentStatus !== "refunded" && (order.paymentStatus === "paid" || order.paymentMethod === "cash")
    && !order.shipmentSnapshot?.changes?.some(c => c.kind==="pickup" && ["approved","applied"].includes(c.state))
    && !order.shipmentSnapshot?.shipments.some(s => s.issue || ["ready","collected","returned","returning"].includes(s.status));
}

export function reminderEligible(order: Order, item: OrderItem) {
  const snapshot = order.shipmentSnapshot;
  return item.orderId === order.id && !!order.shortCode && /^\+9955\d{8}$/.test(order.customerPhone)
    && !["cancelled","pending_payment"].includes(order.status)
    && order.paymentStatus !== "refunded" && (order.paymentStatus === "paid" || order.paymentMethod === "cash")
    && !snapshot?.cancellations?.some(c => !c.product || c.product === item.productId)
    && !snapshot?.refunds?.some(r => r.state === "completed")
    && !snapshot?.shipments.some(s => ["returned","returning","cancelled"].includes(s.status)
       && s.items.some(i => !i.product || i.product === item.productId));
}
