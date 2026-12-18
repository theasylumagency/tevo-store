import { RodoCatalogProvider } from "@/components/storefront/StoreCatalogLink";
import { Suspense, type ReactNode } from "react";
import type { ShellProps } from "@/presentations/contracts";
import theme from "./theme.module.css";
import css from "./shell.module.css";

export function RodoShell({ header, footer, skipLink, children }: ShellProps) {
  return <RodoCatalogProvider><div data-storefront-shell="rodo" className={`${theme.field} ${css.shell}`}>
    {skipLink}
    {header}
    {/* Route content must be mounted once. Never duplicate interactive children in a fallback. */}
    <main id="main-content" tabIndex={-1} data-storefront-presentation="rodo" className={css.main}>{children}</main>
    {footer}
  </div></RodoCatalogProvider>;
}

export function RodoHeaderFrame({ review, children }: { review?: ReactNode; children: ReactNode }) {
  return <header data-storefront-header="rodo" className={`${theme.iron} ${css.header}`}>
    {review}
    <Suspense fallback={<div className={css.pendingNavigation} aria-hidden="true"/>}>{children}</Suspense>
  </header>;
}

export function RodoFooter({ links, contact, payments, storeName }: { links: ReactNode; contact: ReactNode; payments: ReactNode; storeName: string }) {
  return <footer data-storefront-footer="rodo" className={`${theme.iron} ${css.footer}`}>
    <div className={css.footerInner}>
      <div className={css.footerStatement}>
        <p className={css.index}>HUMAN / AUTHORITY</p>
        <p>შენი საქმე.<br/><span>შენი გადაწყვეტილება.</span></p>
        <p className={css.storeIdentity}>მაღაზია: {storeName}</p>
      </div>
      <div className={css.footerLinks}>{links}</div>
      <div className={css.footerDetails}>{contact}{payments}</div>
    </div>
    <div className={css.footerEnd}><span>MORE POWER. STILL YOUR HANDS.</span><span aria-hidden="true">↗</span></div>
  </footer>;
}
