import Link from "next/link";
import type { Order, OrderItem } from "@/db/schema";
import { paymentLabel, refundedTetri } from "@/lib/orders/settlement";
import { pickupNotice } from "@/lib/orders/presentation";
import { formatTetri } from "@/lib/money";
import { changeKindText,changeStateText,stateText,issueText,refundText,shipmentTracking } from "@/lib/delivery/shipment";
import { formatPhone } from "@/lib/phone";
import { t, type MessageKey } from "@/i18n";
import { OrderTotals } from "./OrderTotals";
import { cartCopy } from "./cart/cartCopy";
import styles from "./cart/purchase.module.css";

export function StatusBadge({ status, storefront = false }: { status: string; storefront?: boolean }) {
  const tone = status === "cancelled" ? "bg-line text-ink-2"
    : status === "pending_payment" || status === "pickup_blocked" ? "bg-warn-soft text-warn"
    : status === "completed" ? "bg-ink text-surface" : "bg-accent-soft text-accent";
  return <span className={`${storefront ? styles.storeBadge : "inline-block rounded px-2 py-0.5 text-xs font-medium"} ${tone}`}>{t(`status.${status}` as MessageKey)}</span>;
}

export function PayBadge({ status, storefront = false }: { status: string; storefront?: boolean }) {
  const tone = status === "paid" ? (storefront ? "bg-accent-soft text-accent" : "bg-[var(--ok-soft)] text-[var(--ok)]") : status === "failed" ? "bg-warn-soft text-warn" : "bg-line/60 text-ink-2";
  return <span className={`${storefront ? styles.storeBadge : "inline-block rounded px-2 py-0.5 text-xs"} ${tone}`}>{t(`pay.${status}` as MessageKey)}</span>;
}

export function OrderSummary({ order, items, presentation, sandbox }: { order: Order; items: OrderItem[]; presentation?: "storefront"; sandbox?: boolean }) {
  const label = paymentLabel(order);
  const tracking = shipmentTracking(order);
  const returned = refundedTetri(order.shipmentSnapshot?.refunds ?? []);
  const storefront = presentation === "storefront";
  const blocked = storefront && pickupNotice(order) === "pickup_blocked";
  return (
    <div className={storefront ? styles.receiptGrid : "grid gap-6 lg:grid-cols-[1fr_320px]"}>
      <section className={storefront ? styles.receiptItems : "rounded-card border border-line bg-surface"}>
        <h2 className={storefront ? styles.receiptSectionTitle : "border-b border-line px-4 py-3 font-semibold"}>{t("order.items")}</h2>
        <ul className={storefront ? undefined : "divide-y divide-line"}>
          {items.map((i) => (
            <li key={i.id} className={storefront ? styles.receiptLine : "flex justify-between gap-4 px-4 py-3 text-sm"}>
              <span><Link href={`/p/${i.slug}`} className="font-medium hover:text-accent">{i.name}</Link>
                <span className="text-ink-2"> × {i.quantity}</span>
                <span className={storefront ? styles.receiptUnit : "block text-xs text-ink-2"}>{formatTetri(i.unitPrice)}{storefront && " / ერთეული"}</span></span>
              <span className={storefront ? styles.receiptLineTotal : "whitespace-nowrap"}>{formatTetri(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className={storefront ? styles.receiptTotals : "border-t border-line px-4 py-4"}>
          <OrderTotals subtotal={order.subtotal} deliveryFee={order.deliveryFee}
                       deliveryMethod={order.deliveryMethod === "pickup" ? "pickup" : "delivery"}
                       total={order.total} testId="order-total" presentation={presentation} />
        </div>
      </section>
      <aside className={storefront ? styles.receiptDetails : "space-y-4 text-sm"}>
        <div className={storefront ? styles.receiptDetail : "rounded-card border border-line bg-surface p-4"}>
          <h3 className="mb-1 font-semibold">{t("order.customer")}</h3>
          <p>{order.customerName}</p>
          <p className="text-ink-2">{storefront ? "••• "+order.customerPhone.slice(-4) : formatPhone(order.customerPhone)}{order.customerEmail ? ` · ${order.customerEmail}` : ""}</p>
        </div>
        <div className={storefront ? styles.receiptDetail : "rounded-card border border-line bg-surface p-4"}>
          <h3 className="mb-1 font-semibold">{t("order.delivery")}</h3>
          <p>{t(`checkout.delivery.${order.deliveryMethod}` as MessageKey)}</p>
          {order.deliveryMethod === "delivery" && <p className="text-ink-2">{[order.region, order.city, storefront && order.address ? order.address.slice(0,3)+"•••" : order.address].filter(Boolean).join(", ")}</p>}
          {!!order.shipmentSnapshot?.cancellations?.length && <section><h4>შეკვეთიდან გაუქმებულია</h4>
            {order.shipmentSnapshot.cancellations.map(c=><p key={c.id}>{items.find(i=>i.productId===c.product)?.name??"ნივთი"} × {c.quantity} · {formatTetri(c.amount)}</p>)}
            <p>განახლებული ჯამი · {formatTetri(order.total-order.shipmentSnapshot.cancellations.reduce((sum,c)=>sum+c.amount,0))}</p></section>}
          {order.shipmentSnapshot?.changes?.map(c=><p key={c.id}>{changeKindText[c.kind]} · {changeStateText[c.state]}</p>)}
          {order.shipmentSnapshot?.refunds?.map(r=><p key={r.id}>{refundText[r.state]} · {formatTetri(r.amount)}</p>)}
          {order.pickupPoint && <p>{order.pickupPoint.name} · {order.pickupPoint.address} · {order.pickupPoint.hours}</p>}
          {tracking && <section><h4>{blocked ? t("status.pickup_blocked") : stateText[tracking.summary]}</h4>{tracking.shipments.map((s,index)=>
            <div key={s.id}><strong>გზავნილი {index+1}{s.status && <> · {blocked && s.issue && s.status === "ready" ? t("status.pickup_blocked") : stateText[s.status]}</>}</strong>{s.issue && <p>{issueText[s.issue]}</p>}
              <ul>{s.items.map((i,k)=><li key={k}>{items.find(l=>l.productId===i.product)?.name??"ნივთი"} × {i.quantity}</li>)}</ul></div>)}</section>}
          {order.comment && <p className="mt-2 italic text-ink-2">„{order.comment}“</p>}
        </div>
        <div className={storefront ? styles.receiptDetail : "rounded-card border border-line bg-surface p-4"}>
          <h3 className="mb-1 font-semibold">{t("order.payment")}</h3>
          <p className={storefront ? styles.receiptPayment : "flex items-center gap-2"}>{t(`checkout.payment.${order.paymentMethod}` as MessageKey)}{" "}
            {sandbox ? <strong className="text-warn">ტესტი · {t(`pay.${label}` as MessageKey)}</strong> : <PayBadge status={label} storefront={storefront} />}</p>
          {!sandbox && label === "partially_refunded" && <p>დაბრუნებულია {formatTetri(returned)} · გადახდილი დარჩა {formatTetri(order.total - returned)}</p>}
          {!sandbox && order.paymentStatus === "paid" && order.deliveryMethod === "delivery" && order.deliveryFee === null && <p className="mt-2 leading-relaxed text-ink-2">{cartCopy.paidProductsOnly}</p>}
        </div>
      </aside>
    </div>
  );
}
