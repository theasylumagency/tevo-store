import { t, type MessageKey } from "@/i18n";

/** What each order state asks of staff: act now, wait for someone else, in progress, or done. */
const statusTone: Record<string, string> = {
  new: "act", pending_payment: "wait", confirmed: "progress", ready_for_pickup: "progress", shipped: "progress",
  completed: "ok", cancelled: "quiet",
};
const payTone: Record<string, string> = { paid: "ok", pending: "wait", failed: "wait", unpaid: "quiet", refunded: "quiet", partially_refunded: "progress", awaiting_receipt: "wait" };

export function OrderStatusTag({ status }: { status: string }) {
  return <span className="tone" data-tone={statusTone[status] ?? "quiet"}>{t(`status.${status}` as MessageKey)}</span>;
}
export function PaymentTag({ status }: { status: string }) {
  return <span className="tone" data-tone={payTone[status] ?? "quiet"}>{t(`pay.${status}` as MessageKey)}</span>;
}
