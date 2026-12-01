import Link from "next/link";
import { t } from "@/i18n";
import ui from "@/components/storefront/foundation.module.css";
import theme from "./theme.module.css";
import css from "./catalog.module.css";

export function LabSearchIntro({ query }: { query?: string }) {
  return <div className={css.intro} data-search-presentation="asylum-lab">
    <header className={`${css.hero} ${theme.dark}`}>
      <p className={css.eyebrow}>{query ? "DIALOGUE / SEARCH" : "CATALOG / INDEX"}</p>
      <h1>{query ? `„${query}“` : "კატალოგი"}</h1>
      <p className={ui.lead}>{query ? "ძიების შედეგები — შენი სიტყვებიდან. შეგიძლია ძიება დააზუსტო ან ვარიანტები შეადარო." : "ტექნიკა, ნაწილები და შესაძლებლობები. კატეგორიით, მოდელით ან შენი სამუშაოთი."}</p>
      <div className={css.searchPaths}>
        {query && <Link href="/search">{t("search.catalog")} ↗</Link>}
        <Link href="/choose">სამუშაოს მიხედვით ↗</Link>
      </div>
    </header>
  </div>;
}
