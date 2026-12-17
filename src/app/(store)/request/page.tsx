import { Suspense } from "react";
import { StoreCatalogLink } from "@/components/storefront/StoreCatalogLink";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getStore } from "@/config/store";
import { readPublication } from "@/lib/catalog/published";
import { deliveryInfo } from "@/lib/delivery/local-pickup";
import { deliveryOptions } from "@/lib/delivery/pickup";
import { newRequestToken } from "@/lib/requests/service";
import type { RequestDelivery } from "@/lib/requests/model";
import { productQuestion } from "@/presentations/agrotrade/product-questions";
import { RequestForm } from "@/components/requests/RequestForm";
import ui from "@/components/storefront/foundation.module.css";

export const metadata: Metadata = { title: "სრული პირობების დაზუსტება", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function RequestContent({ searchParams }: PageProps<"/request">) {
  await connection();
  const sp = await searchParams;
  const store = getStore();
  const catalog = sp.product !== undefined ? await readPublication() : null;
  const product = catalog?.products.find(p => p.visible && p.id === sp.product);
  if (sp.product !== undefined && !product) return <section className={ui.state}>
    <h2 className={ui.stateTitle}>პროდუქტი ვერ მოიძებნა</h2>
    <p className={ui.stateCopy}>მოთხოვნისთვის ხელახლა შეარჩიეთ პროდუქტი.</p>
    <StoreCatalogLink className={ui.primaryAction}>კატალოგი</StoreCatalogLink>
  </section>;
  const { methods } = deliveryOptions(store.deliveryMethods, await deliveryInfo());
  const initialDelivery: RequestDelivery = sp.delivery === "delivery" && methods.includes("delivery") ? "delivery"
    : sp.delivery === "pickup" && methods.includes("pickup") ? "pickup" : "undecided";
  const initialQuestion = product && store.id === "agrotrade" ? productQuestion(sp.topic) : "";
  return <RequestForm key={(product?.id ?? "cart") + initialQuestion} initialQuestion={initialQuestion} product={product ? { productId: product.id, name: product.name, slug: product.slug } : null}
    token={newRequestToken()} methods={methods} maxQuantity={store.maxQuantityPerLine} initialDelivery={initialDelivery} />;
}

export default function RequestPage(props: PageProps<"/request">) {
  return <div className="space-y-6">
    <header className="space-y-2"><h1 className={ui.pageTitle}>სრული პირობების დაზუსტება</h1>
      <p className={ui.lead}>გაარკვიეთ ფასი, ხელმისაწვდომობა ან მიწოდების პირობები შეძენის ვალდებულების გარეშე.</p></header>
    <Suspense fallback={<p role="status">იტვირთება…</p>}><RequestContent {...props} /></Suspense>
  </div>;
}
