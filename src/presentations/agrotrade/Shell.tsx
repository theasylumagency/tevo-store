import Link from "next/link";
import type { ContactPresentation } from "@/lib/contact-presentation";
import { DeliveryNotice } from "@/components/DeliveryNotice";
import { Suspense, type ReactNode } from "react";
import { PickerLink } from "./FarmerPaths";
import { Brand } from "./Brand";
import type { ShellProps } from "@/presentations/contracts";
import css from "./store.module.css";

export function AgrotradeShell({ header, footer, skipLink, children }: ShellProps) {
  return <div data-storefront-shell="agrotrade" className={css.shell}>{skipLink}{header}
    <main className={css.main} id="main-content" tabIndex={-1} data-storefront-presentation="agrotrade">{children}</main>
    {footer}
  </div>;
}

export function AgrotradeHeader({ browsing, review, contact, children }: { browsing?: boolean; review: boolean; contact: ContactPresentation; children: ReactNode }) {
  return <header data-storefront-header="agrotrade" className={css.header}>
    <div className={css.toolBar}>
      <div className={css.tools}>
        {(review || browsing) && <div className={css.review}>{browsing ? "ონლაინ შეკვეთა გამორთულია" : "საცდელი მაღაზია"}</div>}
        <Suspense fallback={<Link href="/info/delivery" className={css.shipping}>მიწოდების პირობები</Link>}>
          <DeliveryNotice compactClass={css.shipping}/>
        </Suspense>
        <nav aria-label="მაღაზიის გვერდები">
          <PickerLink equipment>ნაწილები</PickerLink><Link href="/help">როგორ შევარჩიო</Link>
          <Link href="/info/warranty">სერვისი</Link><Link href="/info/contact">კონტაქტი</Link>
        </nav>
        {contact.phone && <a className={css.phone} href={contact.phone.href}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M6 3h2l2 5-2 2a16 16 0 0 0 6 6l2-2 5 2v2a3 3 0 0 1-3 3C10 20 4 14 3 6a3 3 0 0 1 3-3Z"/>
          </svg>{contact.phone.label}
        </a>}
      </div>
    </div>
    <Suspense fallback={<div aria-hidden="true" className={css.pendingMast}/>}>{children}</Suspense>
  </header>;
}

export function AgrotradeFooter({ storeName, links, contact, payments }: {
  storeName: string; links: ReactNode; contact: ReactNode; payments: ReactNode;
}) {
  return <footer data-storefront-footer="agrotrade" className={css.footer}>
    <div className={css.footGrid}>
      <div><Brand name={storeName}/>{contact}</div>
      {links}<div className={css.footPay}><h2>გადახდა</h2>{payments}</div>
    </div>
  </footer>;
}
