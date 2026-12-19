import Link from "next/link";
import { LEGAL } from "@/content/legal";
import { PURCHASE_PAGES } from "@/content/purchase-documents";
import { Suspense } from "react";
import { connection } from "next/server";
import { hasStaffReservations } from "@/lib/catalog/types";
import { getIndex, getNavigation, getUnpricedIndex } from "@/lib/catalog";
import { getStore } from "@/config/store";
import { getStorefrontPresentation } from "@/config/presentation";
import { AgrotradeHeader, AgrotradeFooter } from "@/presentations/agrotrade/Shell";
import { LabHeaderFrame, LabFooter } from "@/presentations/asylum-lab/Shell";
import { RodoHeaderFrame, RodoFooter } from "@/presentations/rodo/Shell";
import { t } from "@/i18n";
import { getSettings } from "@/lib/settings";
import { contactPresentation } from "@/lib/contact-presentation";
import { createSearchIndex } from "@/lib/catalog/search";
import { checkoutRouting } from "@/lib/payments/routing";
import { paymentsMode } from "@/lib/payments/providers";
import { StoreNavigation } from "./StoreNavigation";

async function Navigation() {
  const store = getStore();
  const presentation = getStorefrontPresentation();
  const [nav, { catalog, visible }, {contact}] = await Promise.all([getNavigation(), getIndex(), getSettings()]);
  return <StoreNavigation presentation={presentation} contact={contactPresentation(contact)} maxQuantity={store.maxQuantityPerLine} storeName={store.name} nav={nav} searchIndex={createSearchIndex(catalog, visible)} />;
}

export async function Header() {
  const store = getStore();
  const presentation = getStorefrontPresentation();
  const review = store.showReview && <div className="bg-warn-soft px-4 py-2 text-center text-sm leading-5 text-warn">{t("review.banner")}</div>;
  const navigation = <Navigation/>;
  if (presentation === "agrotrade") {
    // These settings and the catalogue source are independent of timed prices.
    const [{ catalog }, { contact }] = await Promise.all([getUnpricedIndex(), getSettings()]);
    return <AgrotradeHeader browsing={store.id === "agrotrade" && !hasStaffReservations(catalog)} review={store.showReview} contact={contactPresentation(contact)}>{navigation}</AgrotradeHeader>;
  }
  if (presentation === "rodo") return <RodoHeaderFrame review={review}>{navigation}</RodoHeaderFrame>;
  if (presentation === "asylum-lab") return <LabHeaderFrame review={review}>{navigation}</LabHeaderFrame>;
  return <header data-storefront-header="standard" className="relative z-30 border-b border-line bg-surface">{review}{navigation}</header>;
}

/** Match the checkout's runtime payment capabilities, including production payments-off mode. */
async function PaymentNote() {
  await connection();
  const {methods} = await checkoutRouting();
  if (paymentsMode() === "test") return <p>{t("footer.payments.test")}</p>;
  const online = methods.filter((method) => method !== "cash");
  return <div className="space-y-2">
    {methods.length > 0 && <p>{t("footer.payments.available")} {methods.map((method) => t(`checkout.payment.${method}`)).join(" · ")}</p>}
    {online.length > 0 ? <p>{t("footer.payments.secure")}</p> : <p>{t("footer.payments.offline")}</p>}
  </div>;
}

export async function Footer() {
  const presentation = getStorefrontPresentation();
  const { contact } = await getSettings();
  const channels=contactPresentation(contact);
  const phone=channels.phone?.label;
  const links = <div>
          <p className="mb-2 font-semibold">{t("footer.info")}</p>
          <ul className="space-y-1">
            {PURCHASE_PAGES.map((s) => (
              <li key={s}><Link href={`/info/${s}`} className="text-ink-2 hover:text-ink">{t(LEGAL[s].title)}</Link></li>
            ))}
          </ul>
        </div>;
  const contactDetails = (phone || channels.email || channels.hours) && (
            <p className="text-sm text-ink" data-testid="footer-contact">
              {phone && <a href={channels.phone!.href} className="mr-3 font-semibold">{phone}</a>}
              {channels.email && <a href={channels.email.href} className="mr-3 underline">{channels.email.label}</a>}
              {contact.hours && <span className="text-ink-2">{contact.hours}</span>}
            </p>
          );
  const payments = <Suspense fallback={<p>{t("footer.payments.hint")}</p>}><PaymentNote /></Suspense>;
  if (presentation === "agrotrade") return <AgrotradeFooter links={links} contact={contactDetails} payments={payments} storeName={getStore().name}/>;
  if (presentation === "rodo") return <RodoFooter links={links} contact={contactDetails} payments={payments} storeName={getStore().name}/>;
  if (presentation === "asylum-lab") return <LabFooter links={links} contact={contactDetails} payments={payments} storeName={getStore().name}/>;
  return (
    <footer data-storefront-footer="standard" className="mt-16 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-sm sm:grid-cols-[1fr_2fr]">
        {links}
        <div className="space-y-2 text-sm leading-6 text-ink-2">{contactDetails}{payments}</div>
      </div>
    </footer>
  );
}

export function Breadcrumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label={t("nav.breadcrumbs")} className="mb-4 flex flex-wrap items-center gap-1 text-sm leading-6 text-ink-2">
      {items.map((it, i) => (
        <span key={i} className="flex gap-1">
          {i > 0 && <span>/</span>}
          {it.href ? <Link href={it.href} className="hover:text-ink">{it.label}</Link> : <span aria-current="page" className="text-ink">{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}
