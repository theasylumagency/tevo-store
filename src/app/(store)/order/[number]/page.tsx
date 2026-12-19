import { OrderSchedules } from "@/components/cart/OrderSchedules";
import { DeliveryChangeForm } from "@/components/cart/DeliveryChangeForm";
import { deliveryCancelled } from "@/lib/delivery/shipment";
import { Suspense } from "react";
import Link from "next/link";
import { StoreCatalogLink } from "@/components/storefront/StoreCatalogLink";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getOrderDocument, getOrderForCustomer } from "@/lib/orders/service";
import { cookies } from "next/headers";
import { externalBank, isSandboxBank, paymentsMode } from "@/lib/payments/providers";

import { BankPaymentRefresh } from "@/components/cart/BankPaymentRefresh";
import { cancelApplePaymentAction, cancelInstallmentAction, retryPaymentAction } from "@/app/actions/checkout";
import { OrderSummary, StatusBadge } from "@/components/OrderSummary";
import { RetryPaymentButton } from "@/components/cart/RetryPaymentButton";
import { customerOrderPresentation, pickupNotice } from "@/lib/orders/presentation";
import { t } from "@/i18n";
import ui from "@/components/storefront/foundation.module.css";
import styles from "@/components/cart/purchase.module.css";

export const metadata: Metadata = { title: t("checkout.summary"), robots: { index: false, follow: false } };

async function OrderView({ params, searchParams }: PageProps<"/order/[number]">) {
  await connection();   // embedded DB answers synchronously: keep order data out of prerendering
  const [{ number }, sp] = await Promise.all([params, searchParams]);
  const token = (Array.isArray(sp.t) ? sp.t[0] : sp.t) ?? (await cookies()).get("order_" + number)?.value;
  const data = await getOrderForCustomer(number, token);
  if (!data) return <section className={ui.state}>
    <h1 className={ui.stateTitle}>{t("order.not_found")}</h1>
    <p className={ui.stateCopy}>გახსენით შეკვეთის მიღებისას მოწოდებული სრული ბმული. დახმარებისთვის დაგვიკავშირდით.</p>
    <div className={ui.actions}><Link href="/info/contact" className={ui.primaryAction}>კონტაქტი</Link><StoreCatalogLink className={ui.secondaryAction}>{t("cart.continue")}</StoreCatalogLink></div>
  </section>;
  const { order, items } = data;
  const purchaseDocument = await getOrderDocument(order.id);
  const latest = data.payments[0];
  const wallet = latest?.raw as {wallet?:string;submitted?:boolean} | null;
  const unsignedApple = latest?.provider === "bog" && latest.status === "pending" && wallet?.wallet === "applePay" && !wallet.submitted;
  const installment = latest && ["tbc-installment-sandbox","tbc-installment"].includes(latest.provider);
  const awaiting = order.status === "pending_payment" && !["paid","refunded"].includes(order.paymentStatus);
  const resume = awaiting && latest?.status === "pending" && latest.redirectUrl &&
    (latest.provider === "mock" || latest.redirectUrl.startsWith("https://"));
  const retry = awaiting && !latest?.hubPending && (!latest || ["created","cancelled","failed"].includes(latest.status));
  const provider = order.bankProvider ?? latest?.provider;
  const sandbox = isSandboxBank(provider) || (!provider && retry && order.paymentMethod !== "cash" &&
    (paymentsMode() === "bank-sandbox" || (order.paymentMethod === "card" && !!order.khidiSyncedAt)));
  const presentation = customerOrderPresentation(order);

  return (
    <div className={styles.cartBody}>
      <header className={styles.pageHead}>
        <div className={styles.receiptMeta}>
          <h1 className={ui.pageTitle} data-testid="order-number">{t("order.title", { n: order.number! })}</h1>
          <span data-testid="order-status"><StatusBadge status={pickupNotice(order) ?? order.status} storefront /></span>
        </div>
        <p className={styles.summaryHint}>{t("order.keep_link")}</p>
      </header>
      <section className={styles.receiptFeedback} data-tone={sandbox ? "warning" : presentation.tone} role={presentation.canRetryPayment ? "alert" : undefined}
        data-testid={presentation.received ? "order-thanks" : "order-feedback"} aria-labelledby="order-feedback-heading">
        <h2 id="order-feedback-heading">{sandbox ? (provider === "installment-simulation" ? "განვადების სიმულაცია" : "სატესტო გადახდა") : presentation.title}</h2>
        {sandbox ? <p>თანხა რეალურად არ ჩამოგჭრიათ. {provider === "installment-simulation" && "განაცხადი ბანკში არ იგზავნება. "}
          {awaiting && "არ შეიყვანოთ რეალური საბანკო ან ბარათის მონაცემები."}</p> : <p>{presentation.detail}</p>}
        {awaiting && sp.payment_blocked === "stock" && <p role="alert">ხელმისაწვდომობა შეიცვალა ან დასაზუსტებელია. გადახდამდე დაუკავშირდით მაღაზიას და მიუთითეთ შეკვეთის ნომერი.</p>}
        <BankPaymentRefresh paymentStatus={order.paymentStatus} watchBank={Boolean(awaiting && latest && (externalBank(latest.provider) || latest.provider === "bog-sandbox") && ["opening","pending"].includes(latest.status))}/>
        {awaiting && unsignedApple && <form action={cancelApplePaymentAction}>
          <input type="hidden" name="number" value={number}/><input type="hidden" name="t" value={token}/>
          <input type="hidden" name="attempt" value={latest.id}/>
          <button className={ui.quietAction}>Apple Pay-ის გაუქმება</button>
        </form>}
        {awaiting && latest?.provider === "installment-simulation" && latest.status === "pending" && <p>სიმულაციის შედეგი ამ გვერდზე გამოჩნდება.</p>}
        {awaiting && (installment || latest?.provider === "installment-simulation") && latest?.status === "pending" && <form action={cancelInstallmentAction}>
          <input type="hidden" name="number" value={order.number!} /><input type="hidden" name="t" value={token} />
          <input type="hidden" name="attempt" value={latest.id} />
          <button className={ui.quietAction}>განვადების განაცხადის გაუქმება</button>
        </form>}
        {(resume || retry) && sp.payment_blocked !== "stock" && (
          <form action={retryPaymentAction}>
            <input type="hidden" name="number" value={order.number!} /><input type="hidden" name="t" value={token} />
            <input type="hidden" name="attempt" value={data.payments[0]?.id ?? ""} />
            <RetryPaymentButton label={resume ? installment ? "განვადების განაცხადის გაგრძელება" : "გადახდის გაგრძელება" : undefined} />
          </form>
        )}
        {awaiting && <Link className={ui.quietAction} href="/checkout">შეკვეთის ფორმაში დაბრუნება</Link>}
      </section>
      {order.deliveryTariff && order.khidiSyncedAt && !deliveryCancelled(order) && <DeliveryChangeForm id={crypto.randomUUID()} number={order.number!}
        locality={order.deliveryTariff.destination && order.region && order.city ? {region:order.region,city:order.city} : undefined} token={token}/>}
      <OrderSchedules order={order} items={items} token={token} bankPending={data.payments.some(p=>p.hubPending)}/>
      <OrderSummary order={order} items={items} presentation="storefront" sandbox={sandbox} />
      <div className={styles.receiptFooter}>
        {purchaseDocument && <a download={`order-${order.number}.txt`} className={ui.secondaryAction}
          href={`data:text/plain;charset=utf-8,${encodeURIComponent("\uFEFF" + purchaseDocument)}`}>შეკვეთისა და მიღებული პირობების ჩამოტვირთვა</a>}
        <Link href="/info/withdrawal-form" className={ui.quietAction}>{t("legal.withdrawalForm")}</Link>
        <p>კითხვებისთვის მოგვწერეთ ან დაგვირეკეთ და მიუთითეთ შეკვეთის ნომერი.</p>
        <div className={ui.actions}><Link href="/info/contact" className={ui.secondaryAction}>დაკავშირება</Link><StoreCatalogLink className={ui.quietAction}>{t("cart.continue")}</StoreCatalogLink></div>
      </div>
    </div>
  );
}

export default function OrderPage(props: PageProps<"/order/[number]">) {
  return (
    <Suspense fallback={<div role="status" className={styles.cartBody}><p className={styles.loadingNote}>შეკვეთა იტვირთება…</p><div className={`${ui.skeleton} ${styles.loadingSummary}`} aria-hidden="true" /></div>}>
      <OrderView {...props} />
    </Suspense>
  );
}
