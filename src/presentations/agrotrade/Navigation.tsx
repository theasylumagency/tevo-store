import { CartLink } from "@/components/cart/CartLink";
import { ChoiceLinks } from "@/components/choices/ChoiceLinks";
import { SearchBox } from "@/components/SearchBox";
import { GridIcon } from "@/components/StoreIcons";
import type { NavigationChromeProps } from "@/presentations/contracts";
import { Brand } from "./Brand";
import css from "./store.module.css";

export function AgrotradeNavigation({ storeName, searchIndex, catalogOpen, dialogId, onOpenCatalog }: NavigationChromeProps) {
  return <>
    <div className={css.mastRow}>
      <Brand name={storeName}/>
      <button type="button" data-testid="catalog-trigger" className={css.menu} aria-haspopup="dialog"
        aria-expanded={catalogOpen} aria-controls={catalogOpen ? dialogId : undefined} onClick={onOpenCatalog}>
        <GridIcon size={19}/><span>კატალოგი</span>
      </button>
      <div className={css.search}><SearchBox inputId="agrotrade-search" index={searchIndex} storefront="agrotrade"/></div>
      <div className={css.choices}><ChoiceLinks/></div>
      <div className={css.cart}><CartLink/></div>
    </div>
  </>;
}
