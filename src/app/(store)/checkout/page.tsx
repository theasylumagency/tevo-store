import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { GEORGIA_REGIONS, getStore } from "@/config/store";
import { availablePaymentMethods, bankOptions, paymentsMode } from "@/lib/payments/providers";
import { hasStaffReservations, isShowcaseCatalog } from "@/lib/catalog/types";
import { readPublication } from "@/lib/catalog/published";
import { CheckoutForm } from "@/components/cart/CheckoutForm";
import { PurchaseLoading } from "@/components/cart/PurchaseStates";
import { t } from "@/i18n";
import ui from "@/components/storefront/foundation.module.css";
import styles from "@/components/cart/purchase.module.css";

export const metadata: Metadata = { title: t("checkout.title"), robots: { index: false } };

/** Payment options depend on runtime configuration (bank credentials), so they are read per request. */
async function Form() {
  await connection();
  const catalog = await readPublication();
  const manual = hasStaffReservations(catalog);
  if (isShowcaseCatalog(catalog) && !manual) return <p role="status">სატესტო კატალოგში შეძენა გამორთულია.</p>;
  const store = getStore();
  const bankSandbox = ["bog-sandbox", "bank-sandbox"].includes(paymentsMode());
  const deliveryMethods = (manual || bankSandbox) && store.deliveryFee === null && store.deliveryMethods.includes("pickup")
    ? ["pickup" as const, ...store.deliveryMethods.filter(method => method !== "pickup")] : store.deliveryMethods;
  return (
    <><p className={ui.lead}>შეავსეთ საკონტაქტო ინფორმაცია და აირჩიეთ მიღებისა და გადახდის წესი. რეგისტრაცია საჭირო არ არის.</p>
    <CheckoutForm termsVersion={store.termsVersion} cardBanks={bankOptions("card", store.id).map(p => p.id)} paymentMethods={availablePaymentMethods(store.id, store.paymentMethods).filter(method => !manual || method === "cash" || bankSandbox)}
                  deliveryMethods={deliveryMethods} regions={GEORGIA_REGIONS}
                  testMode={!manual && paymentsMode() === "test"} /></>
  );
}

export default function CheckoutPage() {
  return (
    <>
      <header className={styles.pageHead}>
        <Link href="/cart" className={`${ui.quietAction} ${styles.continueLink}`}>კალათაში დაბრუნება</Link>
        <h1 className={ui.pageTitle}>{t("checkout.title")}</h1>
      </header>
      <Suspense fallback={<PurchaseLoading checkout />}><Form /></Suspense>
    </>
  );
}
