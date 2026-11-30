import { EquipmentSelection } from "@/components/badges/EquipmentSelection";
import { BadgeRefresh } from "@/components/badges/BadgeRefresh";
import { badgeView } from "@/lib/badges/public";
import { Suspense } from "react";
import { Footer, Header } from "@/components/Header";
import { getStore } from "@/config/store";
import { getStorefrontPresentation } from "@/config/presentation";
import lab from "@/presentations/asylum-lab/theme.module.css";
import { CartProvider } from "@/components/cart/CartProvider";
import { CatalogPanelProvider } from "@/components/decisions/CatalogPanelProvider";
import { ChoiceProvider } from "@/components/choices/ChoiceProvider";
import { getUnpricedIndex } from "@/lib/catalog";
import { t } from "@/i18n";

async function ScheduledRefresh() {
  const { boundary } = await badgeView();
  return boundary ? <BadgeRefresh boundary={boundary}/> : null;
}

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const store = getStore();
  const presentation = getStorefrontPresentation();
  const { visible } = await getUnpricedIndex();
  return <>
    <a href="#main-content" className="skip-link">{t("nav.skip")}</a>
    <CartProvider storeId={store.id}>
      <ChoiceProvider storeId={store.id} products={visible.map((p) => ({ id: p.id, productType: p.product_type }))}>
      <EquipmentSelection storeId={store.id}><CatalogPanelProvider>
      <Suspense><ScheduledRefresh/></Suspense>
      <Suspense><Header /></Suspense>
      <main id="main-content" tabIndex={-1} data-storefront-presentation={presentation} className={"mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none" + (presentation === "asylum-lab" ? " " + lab.theme : "")}>{children}</main>
      <Footer />
      </CatalogPanelProvider></EquipmentSelection>
      </ChoiceProvider>
    </CartProvider>
  </>;
}
