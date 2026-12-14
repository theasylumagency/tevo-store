import Link from "next/link";
import { AgrotradeCatalogIntro } from "@/presentations/agrotrade/CatalogIntro";
import type { StorefrontPresentation } from "@/config/presentation";
import type { CatalogIntroModel } from "@/lib/catalog/intro";
import { ChevronIcon } from "@/components/StoreIcons";
import ui from "@/components/storefront/foundation.module.css";
import standard from "@/components/storefront/catalog.module.css";
import labCatalog from "@/presentations/asylum-lab/catalog.module.css";
import labTheme from "@/presentations/asylum-lab/theme.module.css";
import rodoCatalog from "@/presentations/rodo/catalog.module.css";
import rodoTheme from "@/presentations/rodo/theme.module.css";

export type CatalogIntroProps = CatalogIntroModel & { presentation: StorefrontPresentation };

/** Visual composition only: both presentations receive the same category, types and links. */
export function CatalogIntro({ presentation, kind, title, lead, count, links }: CatalogIntroProps) {
  if (presentation === "agrotrade") return <AgrotradeCatalogIntro {...{ kind, title, lead, count, links }}/>;
  if (presentation === "standard") return <>
    <header className={standard.pageHead} data-catalog-presentation="standard" data-catalog-kind={kind}>
      <h1 className={ui.pageTitle}>{title}</h1>
      <p className={ui.lead}>{lead}</p>
      {kind === "type" && links.length > 0 && <div className={ui.actions}>{links.map(link => <Link key={link.id} href={link.href} className={ui.quietAction}>{link.label}</Link>)}</div>}
    </header>
    {kind === "category" && <nav aria-label="პროდუქტის ტიპები" className={standard.types}>
      {links.map(link => <Link key={link.id} href={link.href} className={standard.typeLink}>{link.label} <span aria-label={`${link.count} პროდუქტი`}>{link.count}</span></Link>)}
    </nav>}
  </>;

  const lab = presentation === "rodo" ? rodoCatalog : labCatalog;
  const theme = presentation === "rodo" ? rodoTheme : labTheme;
  return <div className={lab.intro} data-catalog-presentation={presentation} data-catalog-kind={kind}>
    <header className={`${lab.hero} ${presentation === "rodo" ? rodoTheme.iron : theme.dark}`}>
      <p className={lab.eyebrow}>CATALOG / INDEX</p>
      <h1>{title}</h1>
      <p className={ui.lead}>{lead}</p>
      <p className={lab.count}><strong>{count}</strong> პროდუქტი კატალოგში</p>
    </header>
    {kind === "category" && links.length > 0 && <nav aria-label="პროდუქტის ტიპები" className={lab.typeNav}>
      <p className={lab.typeLabel}>აირჩიე პროდუქტის ტიპი</p>
      <div className={lab.typeGrid}>{links.map(link => <Link key={link.id} href={link.href} className={lab.typeLink}>
        <span>{link.label}</span><span className={lab.linkMeta}><span aria-label={`${link.count} პროდუქტი`}>{link.count}</span><ChevronIcon size={18}/></span>
      </Link>)}</div>
    </nav>}
    {kind === "type" && links.length > 0 && <div className={lab.help}>
      {links.map(link => <Link key={link.id} href={link.href} className={ui.quietAction}>{link.label}<ChevronIcon size={18}/></Link>)}
    </div>}
  </div>;
}
