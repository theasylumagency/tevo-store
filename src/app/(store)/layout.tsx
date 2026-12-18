import { DeliveryNotice } from "@/components/DeliveryNotice";
import { EquipmentSelection } from "@/components/badges/EquipmentSelection";
import { BadgeRefresh } from "@/components/badges/BadgeRefresh";
import { badgeView } from "@/lib/badges/public";
import { Suspense } from "react";
import { DecisionLinkSignals } from "@/components/analytics/DecisionLinkSignals";
import { Footer, Header } from "@/components/Header";
import { getStore } from "@/config/store";
import { getStorefrontPresentation } from "@/config/presentation";
import { StandardShell } from "@/presentations/standard/Shell";
import { LabShell } from "@/presentations/asylum-lab/Shell";
import rodoStyles from "@/presentations/rodo/shell.module.css";
import { RodoShell } from "@/presentations/rodo/Shell";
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
  const Shell = presentation === "rodo" ? RodoShell : presentation === "asylum-lab" ? LabShell : StandardShell;
  return <>
    <CartProvider storeId={store.id}>
      <ChoiceProvider storeId={store.id} products={visible.map((p) => ({ id: p.id, productType: p.product_type }))}>
      <EquipmentSelection storeId={store.id}><CatalogPanelProvider>
      <DecisionLinkSignals />
      <Suspense><ScheduledRefresh/></Suspense>
      <Shell skipLink={<a href="#main-content" className="skip-link">{t("nav.skip")}</a>} header={<><Suspense fallback={presentation === "rodo" ? <div aria-hidden="true" className={rodoStyles.pendingDelivery}/> : null}><DeliveryNotice/></Suspense><Suspense><Header /></Suspense></>} footer={<Footer />}>{children}</Shell>
      </CatalogPanelProvider></EquipmentSelection>
      </ChoiceProvider>
    </CartProvider>
  </>;
}
