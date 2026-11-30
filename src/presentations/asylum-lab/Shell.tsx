import { Suspense, type ReactNode } from "react";
import type { ShellProps } from "@/presentations/contracts";
import theme from "./theme.module.css";
import css from "./shell.module.css";
import { LabMain } from "./Main";

export function LabShell({ header, footer, skipLink, children }: ShellProps) {
  return <div data-storefront-shell="asylum-lab" className={`${theme.theme} ${css.shell}`}>
    {skipLink}
    {header}
    <Suspense fallback={<main id="main-content" tabIndex={-1} data-storefront-presentation="asylum-lab" className={css.main}>{children}</main>}>
      <LabMain>{children}</LabMain>
    </Suspense>
    {footer}
  </div>;
}

export function LabHeaderFrame({ review, children }: { review?: ReactNode; children: ReactNode }) {
  return <header data-storefront-header="asylum-lab" className={`${theme.dark} ${css.header}`}>{review}{children}</header>;
}

export function LabFooter({ links, contact, payments, storeName }: { links: ReactNode; contact: ReactNode; payments: ReactNode; storeName: string }) {
  return <footer data-storefront-footer="asylum-lab" className={`${theme.dark} ${css.footer}`}>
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
