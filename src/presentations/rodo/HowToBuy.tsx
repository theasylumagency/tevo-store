import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getStore, type DeliveryMethod } from "@/config/store";
import { availablePaymentMethods } from "@/lib/payments/providers";
import type { ContactPresentation } from "@/lib/contact-presentation";
import { t } from "@/i18n";
import css from "./howtobuy.module.css";

/** Same runtime capability check as checkout and the footer: a method appears only when a customer can use it. */
async function PaymentFacts() {
  await connection();
  const store = getStore();
  const methods = availablePaymentMethods(store.id, store.paymentMethods);
  if (!methods.length) return <PaymentPending/>;
  return <ul className={css.facts} data-how-to-buy-payments={methods.join(" ")}>
    {methods.map(method => <li key={method}>
      <strong>{t(`checkout.payment.${method}`)}</strong>
      <span>{t(`checkout.payment.${method}.hint` as `checkout.payment.${typeof method}`)}</span>
    </li>)}
  </ul>;
}
function PaymentPending() {
  return <ul className={css.facts}><li><span>{t("footer.payments.hint")}</span></li></ul>;
}

function DeliveryFacts({ methods, pickupAddress }: { methods: DeliveryMethod[]; pickupAddress: string | null }) {
  return <ul className={css.facts} data-how-to-buy-delivery={methods.join(" ")}>
    {methods.includes("delivery") && <li><strong>{t("checkout.delivery.delivery")}</strong><span>{t("checkout.delivery.delivery.hint")}</span></li>}
    {methods.includes("pickup") && <li><strong>თვითგატანა</strong><span>{pickupAddress ?? t("checkout.delivery.pickup.hint")}</span></li>}
  </ul>;
}

/** Four honest steps from choice to receipt. Every fact is read from the store's checkout configuration. */
export function HowToBuy({ contact, delivery, pickupAddress }: {
  contact: ContactPresentation; delivery: DeliveryMethod[]; pickupAddress: string | null;
}) {
  const steps = [
    { id: "choose", title: "აირჩიე", text: "მოძებნე მოდელით ან აღწერე, რისი გაკეთება გინდა. საინტერესო მოდელები გვერდიგვერდ შეადარე.",
      facts: <ul className={css.facts}>
        <li><Link href="/search" className={css.inline}>სრული კატალოგი</Link></li>
        {contact.phone && <li><span>არ ხარ დარწმუნებული?</span> <a href={contact.phone.href} className={css.inline}>{contact.phone.label}</a></li>}
      </ul> },
    { id: "order", title: "შეუკვეთე", text: "კალათიდან შეკვეთის გასაფორმებლად სახელი და ტელეფონი საკმარისია, კურიერით მიღებისას მისამართიც.",
      facts: <ul className={css.facts}><li><span>მიღების დეტალებს ტელეფონით შეგითანხმებთ.</span></li></ul> },
    { id: "pay", title: "გადაიხადე", text: "აირჩიე გადახდის ის გზა, რომელიც შეკვეთის გაფორმებისას ეკრანზე გამოჩნდება.",
      facts: <Suspense fallback={<PaymentPending/>}><PaymentFacts/></Suspense> },
    { id: "receive", title: "მიიღე", text: delivery.includes("delivery") ? "მოგიტანთ მისამართზე, ან თავად წაიღებ." : "შეკვეთას თავად წაიღებ.",
      facts: <DeliveryFacts methods={delivery} pickupAddress={pickupAddress}/> },
  ];
  return <section className={css.section} aria-labelledby="how-to-buy-title" data-testid="how-to-buy">
    <header className={css.head}>
      <p className={css.mono}>4 ნაბიჯი · არჩევიდან მიღებამდე</p>
      <h2 id="how-to-buy-title">როგორ <span>იყიდო.</span></h2>
    </header>
    <ol className={css.steps}>
      {steps.map((step, index) => <li key={step.id} className={css.step} data-how-to-buy-step={step.id}>
        <div className={css.stepHead} aria-hidden="true">
          <span className={css.num}>{String(index + 1).padStart(2, "0")}</span>
          {index < steps.length - 1 && <span className={css.rail}/>}
        </div>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        {step.facts}
      </li>)}
    </ol>
    <nav className={css.after} aria-label="შეძენის პირობები">
      <span>დეტალური პირობები:</span>
      <Link href="/info/delivery">მიწოდება და გადახდა</Link>
      <Link href="/info/returns">დაბრუნება</Link>
      <Link href="/info/warranty">გარანტია და სერვისი</Link>
    </nav>
  </section>;
}
