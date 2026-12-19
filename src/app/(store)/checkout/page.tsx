import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { GEORGIA_REGIONS, getStore } from "@/config/store";
import { paymentsMode } from "@/lib/payments/providers";
import { checkoutRouting, bankName } from "@/lib/payments/routing";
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
  if (getStore().id === "agrotrade" && !manual) return <p role="status">ონლაინ შეკვეთა დროებით გამორთულია.</p>;
  if (isShowcaseCatalog(catalog) && !manual) return <p role="status">სატესტო კატალოგში შეძენა გამორთულია.</p>;
  const store = getStore();
  const routes = await checkoutRouting();
  const mode = paymentsMode();
  const bankSandbox = store.id === "agrotrade" && mode === "bank-sandbox";
  const onlineAllowed = !manual || ["bog-sandbox","bank-sandbox","live"].includes(mode);
  const methods = routes.methods.filter(m => m === "cash" || onlineAllowed);
  return (
    <><p className={ui.lead}>შეავსეთ საკონტაქტო ინფორმაცია და აირჩიეთ მიღებისა და გადახდის წესი. რეგისტრაცია საჭირო არ არის.</p>
    {bankSandbox && <p className={`${ui.notice} ${styles.warning}`} role="status">
      <strong>ონლაინ გადახდა სატესტო რეჟიმშია.</strong>{" "}
      არ შეიყვანოთ რეალური საბანკო ან ბარათის მონაცემები.
      {routes.installments.some(p => p.id === "installment-simulation") && " თიბისის განვადება სიმულირებულია. განაცხადი ბანკში არ იგზავნება."}
    </p>}
    <CheckoutForm termsVersion={store.termsVersion} paymentMethods={methods}
                  installments={routes.installments.map(p => ({id:p.id, bank:bankName(p.id)}))}
                  loanClientId={routes.installments.some(p => p.id === "bog") ? process.env["BOG_CLIENT_ID_" + store.id.toUpperCase()] : undefined}
                  wallets={{applePay:onlineAllowed && store.paymentMethods.includes("card") ? routes.applePay?.config : undefined,
                    googlePay:onlineAllowed && store.paymentMethods.includes("card") ? routes.googlePay?.config : undefined}}
                  storeName={store.name}
                  deliveryMethods={store.deliveryMethods} regions={GEORGIA_REGIONS}
                  bankSandbox={bankSandbox} testMode={!manual && mode === "test"} /></>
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
