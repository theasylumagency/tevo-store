import type { ReactNode } from "react";
import Link from "next/link";
import type { ShellProps } from "@/presentations/contracts";
import css from "./store.module.css";

export function AgrotradeShell({ header, footer, skipLink, children }: ShellProps) {
  return <div data-storefront-shell="agrotrade" className={css.shell}>{skipLink}{header}
    <main className={css.main} id="main-content" tabIndex={-1} data-storefront-presentation="agrotrade">{children}</main>
    {footer}
  </div>;
}

export function AgrotradeHeader({ review, children }: { review: boolean; children: ReactNode }) {
  return <header data-storefront-header="agrotrade" className={css.header}>
    {review && <div className={css.review}>საცდელი მაღაზია</div>}{children}
  </header>;
}

export function AgrotradeFooter({ storeName, links, contact, payments }: {
  storeName: string; links: ReactNode; contact: ReactNode; payments: ReactNode;
}) {
  return <footer data-storefront-footer="agrotrade" className={css.footer}>
    <div className={css.footGrid}>
      <div><Link href="/" className={css.wordmark}>{storeName}</Link>{contact}</div>
      {links}<div className={css.footPay}><h2>გადახდა</h2>{payments}</div>
    </div>
  </footer>;
}
