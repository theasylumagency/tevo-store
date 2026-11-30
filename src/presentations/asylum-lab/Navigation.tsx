"use client";
import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { navigationText as text } from "@/i18n/navigation";
import { CartLink } from "@/components/cart/CartLink";
import { ChoiceLinks } from "@/components/choices/ChoiceLinks";
import { SearchBox } from "@/components/SearchBox";
import { GridIcon } from "@/components/StoreIcons";
import type { CatalogSearchIndex } from "@/lib/catalog/search";
import type { NavigationChromeProps } from "@/presentations/contracts";
import css from "./shell.module.css";

function RouteSearch({ index }: { index: CatalogSearchIndex }) {
  // The homepage already owns the dialogue. Every other route has full search here.
  const pathname = usePathname();
  return pathname === "/" ? null : <div className={css.search}><SearchBox index={index}/></div>;
}

export function LabWordmark() {
  return <Link href="/" data-store-wordmark="" aria-label="Asylum — მთავარი" className={css.wordmark}>ASYLUM<span>.</span></Link>;
}

export function LabNavigation({ searchIndex, contact, catalogOpen, dialogId, onOpenCatalog }: NavigationChromeProps) {
  return <div className={css.navigation} data-navigation-renderer="asylum-lab">
    <div className={css.bar}>
      <LabWordmark/>
      <button type="button" onClick={onOpenCatalog} aria-haspopup="dialog" aria-expanded={catalogOpen}
        aria-controls={catalogOpen ? dialogId : undefined} data-testid="catalog-trigger" className={css.catalog}>
        <GridIcon size={18}/><span>{text.catalog}</span>
      </button>
      <Suspense><RouteSearch index={searchIndex}/></Suspense>
      <div className={css.cart}><CartLink/></div>
    </div>
    <div className={css.tools}>
      <div className={css.toolsInner}>
        <span className={css.index} aria-hidden="true">COMMERCE LAB / 004</span>
        <ChoiceLinks/>
        {contact.phone ? <a className={css.contact} href={contact.phone.href}>{contact.phone.label}</a>
          : contact.email ? <a className={css.contact} href={contact.email.href}>ელფოსტა</a> : null}
      </div>
    </div>
  </div>;
}
