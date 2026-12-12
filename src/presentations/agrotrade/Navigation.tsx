import Link from "next/link";
import { CartLink } from "@/components/cart/CartLink";
import { ChoiceLinks } from "@/components/choices/ChoiceLinks";
import { SearchBox } from "@/components/SearchBox";
import { GridIcon } from "@/components/StoreIcons";
import type { NavigationChromeProps } from "@/presentations/contracts";
import { Brand } from "./Brand";
import css from "./store.module.css";

export function AgrotradeNavigation({ storeName, searchIndex, contact, catalogOpen, dialogId, onOpenCatalog }: NavigationChromeProps) {
  return <>
    <div className={css.toolBar}>
      <div className={css.tools}>
        <nav aria-label="მაღაზიის გვერდები">
          <Link href="/choose/parts">ნაწილები</Link><Link href="/help">როგორ შევარჩიო</Link>
          <Link href="/info/warranty">სერვისი</Link><Link href="/info/contact">კონტაქტი</Link>
        </nav>
        {contact.phone && <a className={css.phone} href={contact.phone.href}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M6 3h2l2 5-2 2a16 16 0 0 0 6 6l2-2 5 2v2a3 3 0 0 1-3 3C10 20 4 14 3 6a3 3 0 0 1 3-3Z"/>
          </svg>{contact.phone.label}
        </a>}
      </div>
    </div>
    <div className={css.mastRow}>
      <Brand name={storeName}/>
      <button type="button" data-testid="catalog-trigger" className={css.menu} aria-haspopup="dialog"
        aria-expanded={catalogOpen} aria-controls={catalogOpen ? dialogId : undefined} onClick={onOpenCatalog}>
        <GridIcon size={19}/><span>კატალოგი</span>
      </button>
      <div className={css.search}><SearchBox index={searchIndex}/></div>
      <div className={css.choices}><ChoiceLinks/></div>
      <div className={css.cart}><CartLink/></div>
    </div>
  </>;
}
