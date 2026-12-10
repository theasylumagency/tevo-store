import Link from "next/link";
import { CartLink } from "@/components/cart/CartLink";
import { ChoiceLinks } from "@/components/choices/ChoiceLinks";
import { SearchBox } from "@/components/SearchBox";
import { GridIcon } from "@/components/StoreIcons";
import type { NavigationChromeProps } from "@/presentations/contracts";
import css from "./store.module.css";

export function AgrotradeNavigation({ storeName, searchIndex, contact, catalogOpen, dialogId, onOpenCatalog }: NavigationChromeProps) {
  return <div className={css.masthead}>
    <div className={css.mastRow}>
      <Link href="/" className={css.wordmark} aria-label={storeName + " — მთავარი"} data-store-wordmark="">{storeName}</Link>
      <button type="button" data-testid="catalog-trigger" className={css.menu} aria-haspopup="dialog"
        aria-expanded={catalogOpen} aria-controls={catalogOpen ? dialogId : undefined} onClick={onOpenCatalog}>
        <GridIcon size={18}/>კატალოგი
      </button>
      <div className={css.search}><SearchBox index={searchIndex}/></div>
      <div className={css.cart}><CartLink/></div>
    </div>
    <div className={css.tools}>
      <nav aria-label="მაღაზიის გვერდები"><Link href="/choose/parts">ნაწილები</Link><Link href="/help">როგორ შევარჩიო</Link>
        <Link href="/info/warranty">სერვისი</Link><Link href="/info/contact">კონტაქტი</Link></nav>
      {contact.phone && <a className={css.phone} href={contact.phone.href}>{contact.phone.label}</a>}
      <ChoiceLinks/>
    </div>
  </div>;
}
