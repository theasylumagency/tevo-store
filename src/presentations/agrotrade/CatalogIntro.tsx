import Link from "next/link";
import type { CatalogIntroModel } from "@/lib/catalog/intro";
import { Arrow } from "./Brand";
import css from "./store.module.css";

export function AgrotradeCatalogIntro({ kind, title, count, links }: CatalogIntroModel) {
  return <div data-catalog-presentation="agrotrade" data-catalog-kind={kind} className={css.directory}>
    <header><h1>{title}</h1><span>{count} პროდუქტი</span></header>
    {links.length > 0 && <nav aria-label={kind === "category" ? "პროდუქტის ტიპები" : "შერჩევის გზამკვლევი"}>
      {links.map(link => <Link key={link.id} href={link.href}>
        {link.id==="soil" ? "მოტობლოკის შერჩევა ნაკვეთის მიხედვით" : link.label}{link.count !== undefined && <span>({link.count})</span>}<Arrow diagonal/>
      </Link>)}
    </nav>}
  </div>;
}
