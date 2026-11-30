"use client";
import Link from "next/link";
import { navigationText as text } from "@/i18n/navigation";
import { CartLink } from "@/components/cart/CartLink";
import { ChoiceLinks } from "@/components/choices/ChoiceLinks";
import { SearchBox } from "@/components/SearchBox";
import { ChevronIcon, GridIcon } from "@/components/StoreIcons";
import type { NavigationChromeProps } from "@/presentations/contracts";

/** Reference navigation; deliberately retains its original composition. */
export function StandardNavigation({ storeName, searchIndex, quickLinks, contact, catalogOpen, dialogId, onOpenCatalog }: NavigationChromeProps) {
  return <>
      <div className="mx-auto grid max-w-7xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 px-4 py-4 lg:grid-cols-[auto_auto_minmax(280px,1fr)_auto] lg:gap-x-6 lg:py-5">
        <Link href="/" data-store-wordmark="" aria-label={`${storeName} — მთავარი`} className="col-start-2 row-start-1 max-w-full truncate justify-self-center text-2xl font-bold tracking-tight lg:col-start-1 lg:justify-self-start lg:pr-2 lg:text-[28px]">{storeName}</Link>
        <button type="button" onClick={onOpenCatalog} aria-haspopup="dialog" aria-expanded={catalogOpen} aria-controls={catalogOpen ? dialogId : undefined}
          className="col-start-1 row-start-1 flex min-h-12 items-center justify-self-start gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold transition-colors hover:bg-bg lg:col-start-2 lg:gap-2.5 lg:border-ink lg:bg-ink lg:px-4 lg:text-white lg:hover:bg-ink/90"
          data-testid="catalog-trigger">
          <GridIcon size={19} /><span>{text.catalog}</span><ChevronIcon size={15} className="hidden rotate-90 lg:block" />
        </button>
        <div className="col-span-3 row-start-2 min-w-0 lg:col-span-1 lg:col-start-3 lg:row-start-1"><SearchBox index={searchIndex} /></div>
        <div className="col-start-3 row-start-1 justify-self-end lg:col-start-4 [&_a]:min-h-12 [&_a]:min-w-12 [&_a]:justify-center [&_a]:rounded-xl"><CartLink /></div>
      </div>
      <div className="border-t border-line/70">
        <div className="mx-auto flex min-h-12 max-w-7xl flex-wrap items-center justify-between gap-x-5 gap-y-0 px-4">
          <nav aria-label="სწრაფი გადასვლა" className="hidden min-w-0 items-center gap-4 lg:flex">
            {quickLinks.map((item, i) => <Link key={item.id} href={item.href} className={`${i > 2 ? "hidden xl:flex" : "flex"} min-h-11 items-center whitespace-nowrap text-sm text-ink-2 transition-colors hover:text-accent`}>{item.label}</Link>)}
          </nav>
          <ChoiceLinks />
          {contact.phone?<a href={contact.phone.href} className="hidden min-h-11 shrink-0 items-center text-sm font-medium text-ink-2 hover:text-accent lg:flex">{contact.phone.label}</a>:contact.email?<a href={contact.email.href} className="hidden min-h-11 shrink-0 items-center text-sm font-medium text-ink-2 hover:text-accent lg:flex">ელფოსტა</a>:null}
        </div>
      </div>
  </>;
}
