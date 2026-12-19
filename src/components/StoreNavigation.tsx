"use client";

import Link from "next/link";
import { StoreCatalogLink } from "@/components/storefront/StoreCatalogLink";
import { isIndustrialPresentation, type StorefrontPresentation } from "@/config/presentation";
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { CatalogSearchIndex } from "@/lib/catalog/search";
import { navigationText as text } from "@/i18n/navigation";
import { OverlayDialog } from "./OverlayDialog";
import { menuRoots } from "@/lib/catalog/category-navigation";
import { CategoryLinks, CategoryMark } from "./storefront/CategoryLinks";
import { ChevronIcon, CloseIcon } from "./StoreIcons";
import { useCatalogPanel } from "./decisions/CatalogPanelProvider";
import { WorkView, EquipmentView } from "./decisions/MegaPanelViews";
import type { PanelView } from "@/lib/decisions/mega-panel";
import type { ContactPresentation } from "@/lib/contact-presentation";
import { reportDecisionEvent } from "@/lib/analytics/client";
import mega from "./decisions/mega-panel.module.css";
import { AgrotradeNavigation } from "@/presentations/agrotrade/Navigation";
import { StandardNavigation } from "@/presentations/standard/Navigation";
import { LabNavigation } from "@/presentations/asylum-lab/Navigation";
import labTheme from "@/presentations/asylum-lab/theme.module.css";
import { RodoNavigation } from "@/presentations/rodo/Navigation";
import rodoTheme from "@/presentations/rodo/theme.module.css";

export interface NavigationCategory {
  parent_id?: string | null;
  photo?: string;
  nav_hidden?: boolean;
  id: string;
  slug: string;
  name: string;
  count: number;
  types: { id: string; slug: string; name: string; count: number }[];
}

const categoryHref = (category: NavigationCategory) => `/catalog/${category.slug}`;
const typeHref = (category: NavigationCategory, type: NavigationCategory["types"][number]) => `${categoryHref(category)}/${type.slug}`;

function BrandLinks({ index, category, close }: { index: CatalogSearchIndex; category: NavigationCategory; close: () => void }) {
  const ids = new Set(index.categories.filter(c => c.id === category.id || c.ancestors?.includes(category.id)).map(c => c.id));
  const counts=new Map<string,number>();
  for(const p of index.products) if(ids.has(p.categoryId) && p.brandId) counts.set(p.brandId,(counts.get(p.brandId)??0)+1);
  const brands=index.brands.filter(b=>counts.has(b.id)).sort((a,b)=>(counts.get(b.id)??0)-(counts.get(a.id)??0)||a.name.localeCompare(b.name));
  if(!brands.length)return null;
  return <details className="my-4 rounded-xl border border-line p-3"><summary className="cursor-pointer font-semibold text-sm">ბრენდები ამ კატეგორიაში</summary><div className="mt-2 flex flex-wrap gap-2">{brands.map(b=><Link key={b.id} onNavigate={close} href={categoryHref(category)+"?"+new URLSearchParams({brand:b.id})} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm">{b.name}<span className="text-ink-2">{counts.get(b.id)}</span></Link>)}</div></details>;
}

export function StoreNavigation({ storeName, nav, searchIndex, contact, maxQuantity, presentation = "standard" }: {
  contact: ContactPresentation;
  presentation?: StorefrontPresentation;
  maxQuantity:number;
  storeName: string;
  nav: NavigationCategory[];
  searchIndex: CatalogSearchIndex;
}) {
  const industrial = isIndustrialPresentation(presentation);
  const Navigation = presentation === "agrotrade" ? AgrotradeNavigation : presentation === "rodo" ? RodoNavigation : presentation === "asylum-lab" ? LabNavigation : StandardNavigation;
  const theme = presentation === "rodo" ? rodoTheme : labTheme;
  const panel = useCatalogPanel();
  const closePanel = panel?.closePanel;
  const open = panel?.selection !== null && panel?.selection !== undefined;
  const view = panel?.selection?.view ?? "categories";
  const [selected, setSelected] = useState<string | null>(null);
  const [mobileCategory, setMobileCategory] = useState<string | null>(null);
  const lastMobileCategory = useRef<string | null>(null);
  const dialogId = useId();
  const body = useRef<HTMLDivElement>(null);
  const listPosition = useRef(0);

  useLayoutEffect(() => {
    return () => {
      closePanel?.();
      setMobileCategory(null);
      lastMobileCategory.current = null;
    };
  }, [closePanel]);

  const roots = menuRoots(nav);
  const desktopCategory = roots.find((category) => category.id === selected) ?? roots[0];
  const mobileCurrent = roots.find((category) => category.id === mobileCategory);
  const types = nav.flatMap((category) => category.types.map((type) => ({ ...type, href: typeHref(category, type) })));
  const quickLinks = [
    { id: "MOTOBLOCK", label: text.motoblocks },
    { id: "SPRAYER", label: text.sprayers },
    { id: "WATER_PUMP", label: text.pumps },
    { id: "GENERATOR", label: text.generators },
    { id: "SPARE_PART", label: text.spareParts },
  ].flatMap((item) => {
    const type = types.find((type) => type.id === item.id);
    return type ? [{ ...item, href: type.href }] : [];
  });

  function close() { panel?.closePanel(); setMobileCategory(null); lastMobileCategory.current = null; }
  function changeView(next: PanelView, task?:string) {
    body.current?.scrollTo(0, 0);
    panel?.openPanel(next, task ?? panel.selection?.task, panel.selection?.brand);
    void reportDecisionEvent(next === "categories" ? "mega_categories" : next === "work" ? "mega_work" : "mega_equipment");
  }
  function openCatalog(event: MouseEvent<HTMLButtonElement>) {
    // Some touch browsers do not focus clicked buttons. Restore focus to the
    // catalog trigger on close, rather than reopening a previously focused search.
    event.currentTarget.focus({ preventScroll: true });
    setMobileCategory(null);
    lastMobileCategory.current = null;
    panel?.openPanel("categories");
    void reportDecisionEvent("mega_categories");
  }

  return (
    <div className={industrial ? "relative z-40 bg-bg" : "relative z-40 bg-surface"}>
      <Navigation storeName={storeName} searchIndex={searchIndex} quickLinks={quickLinks} contact={contact} catalogOpen={open} dialogId={dialogId} onOpenCatalog={openCatalog}/>

      <OverlayDialog id={dialogId} open={open} onClose={close} labelledBy={`${dialogId}-title`}
        className={mega.dialog + (industrial ? " " + theme.theme : "")}>
        <div className={mega.frame}>
          <div className={mega.top}>
            <h2 id={`${dialogId}-title`} className="text-xl font-bold">{text.catalog}</h2>
            <button type="button" onClick={close} aria-label={text.closeCatalog} data-dialog-autofocus className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-ink-2 transition-colors hover:bg-bg"><CloseIcon /></button>
          </div>

          <nav className={mega.tabs} aria-label="კატალოგის ხედები">
            {([["categories","კატეგორიები"],["work","სამუშაო"],["equipment","ჩემი ტექნიკა"]] as const).map(([id,label])=>
              <button key={id} type="button" data-testid={"mega-tab-"+id} aria-pressed={view===id} className={mega.tab} onClick={()=>changeView(id)}>{label}</button>)}
          </nav>
          <div ref={body} className={mega.body}>
            {view === "categories" && <>
            <div className="lg:hidden">
              {mobileCurrent ? (
                <div className="px-4 pb-4">
                  <button type="button" onClick={() => { lastMobileCategory.current = mobileCurrent.id; setMobileCategory(null); }} autoFocus className={mega.back}><ChevronIcon size={16} className="rotate-180" />{text.catalogAll}</button>
                  <div className="mb-5 flex items-center gap-3"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent"><CategoryMark category={mobileCurrent} size={mobileCurrent.photo ? 48 : 25}/></span><div><h3 className="text-lg font-bold leading-snug wrap-anywhere">{mobileCurrent.name}</h3><p className="mt-1 text-sm text-ink-2">{mobileCurrent.count} {text.products}</p></div></div>
                  <Link href={categoryHref(mobileCurrent)} onNavigate={close} className="mb-4 flex min-h-12 items-center justify-center rounded-xl bg-accent px-4 text-sm font-semibold text-accent-ink">{text.categoryAll}</Link>
                  <CategoryLinks items={nav.filter(c => c.parent_id === mobileCurrent.id)} close={close}/>
                  <nav aria-label={mobileCurrent.name} className="divide-y divide-line">
                    {mobileCurrent.types.map((type) => <Link key={type.id} href={typeHref(mobileCurrent, type)} onNavigate={close} className="flex min-h-16 items-center justify-between gap-3 py-3 text-base"><span>{type.name}</span><span className="rounded-md bg-bg px-2 py-1 text-sm text-ink-2">{type.count}</span></Link>)}
                  </nav>
                  <BrandLinks index={searchIndex} category={mobileCurrent} close={close}/>
                </div>
              ) : (
                <nav aria-label={text.catalogAll} className="p-2.5">
                  {roots.map((category) => <button key={category.id} type="button" onClick={() => {
                      listPosition.current = body.current?.scrollTop ?? 0;
                      body.current?.scrollTo(0, 0);
                      setMobileCategory(category.id);
                      setSelected(category.id);
                    }}
                    ref={node => {
                      if (node && lastMobileCategory.current === category.id) {
                        node.focus({ preventScroll: true });
                        body.current?.scrollTo(0, listPosition.current);
                        lastMobileCategory.current = null;
                      }
                    }}
                    className="flex min-h-16 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-bg">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-bg text-ink-2"><CategoryMark category={category} size={category.photo ? 44 : 24}/></span>
                    <span className="min-w-0 flex-1"><span className="block text-[.94rem] font-medium leading-snug wrap-anywhere">{category.name}</span><span className="mt-1 block text-sm text-ink-2">{category.count} {text.products}</span></span>
                    <ChevronIcon size={17} className="shrink-0 text-ink-2" />
                  </button>)}
                </nav>
              )}
            </div>

            {desktopCategory && <div className={mega.categories}>
              <nav aria-label={text.catalogAll} className="border-r border-line bg-bg/70 p-3">
                {roots.map((category) => <button type="button" key={category.id} onClick={() => { setSelected(category.id); setMobileCategory(category.id); }} aria-pressed={desktopCategory.id === category.id}
                  className={`flex min-h-[62px] w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition-colors ${desktopCategory.id === category.id ? "bg-surface font-semibold text-accent shadow-sm" : "text-ink-2 hover:bg-surface"}`}>
                  <CategoryMark category={category} size={category.photo ? 36 : 22}/>
                  <span className="min-w-0 flex-1 leading-relaxed wrap-anywhere">{category.name}</span>
                  <ChevronIcon size={15} className={`shrink-0 ${desktopCategory.id === category.id ? "opacity-100" : "opacity-35"}`} />
                </button>)}
              </nav>
              <section key={desktopCategory.id} aria-label={desktopCategory.name} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                  <div><h3 className="text-xl font-bold leading-relaxed wrap-anywhere">{desktopCategory.name}</h3><p className="mt-1 text-sm text-ink-2">{desktopCategory.count} {text.products}</p></div>
                  <Link href={categoryHref(desktopCategory)} onNavigate={close} className={mega.browse}>
                    {text.categoryAll}<ChevronIcon size={16}/>
                  </Link>
                </div>
                <CategoryLinks items={nav.filter(c => c.parent_id === desktopCategory.id)} close={close}/>
                <nav aria-label={desktopCategory.name} className="my-5 grid grid-cols-2 gap-3">
                  {desktopCategory.types.map((type) => <Link key={type.id} href={typeHref(desktopCategory, type)} onNavigate={close} className="group min-h-20 rounded-xl border border-line p-3 transition-colors hover:border-accent/40 hover:bg-accent-soft/40"><span className="block text-base font-semibold leading-relaxed group-hover:text-accent">{type.name}</span><span className="mt-2 block text-sm text-ink-2">{type.count} {text.products}</span></Link>)}
                </nav>
                <BrandLinks index={searchIndex} category={desktopCategory} close={close}/>
              </section>
            </div>}

            </>}
            {open && <div hidden={view!=="work"} className={view==="work"?mega.pane:undefined}>
              <WorkView soilGuide={presentation==="agrotrade"} index={searchIndex} initialTask={panel?.selection?.task} close={close} maxQuantity={maxQuantity} openEquipment={task=>changeView("equipment",task)}/>
            </div>}
            {open && <div hidden={view!=="equipment"} className={view==="equipment"?mega.pane:undefined}>
              <EquipmentView agrotrade={presentation==="agrotrade"} initialQuery={panel?.selection?.modelQuery} key={panel?.selection?.modelQuery??panel?.selection?.modelId??panel?.selection?.task??"no-task"} modelId={panel?.selection?.modelId} index={searchIndex} initialBrand={panel?.selection?.brand} taskContext={panel?.selection?.task} maxQuantity={maxQuantity} contactAvailable={!!(contact.phone||contact.email)} close={close}/>
            </div>}
            <nav aria-label="მომხმარებლის დახმარება" className={mega.help}>
              <StoreCatalogLink onNavigate={close} className="flex min-h-11 items-center text-sm text-ink-2 hover:text-accent">სრული კატალოგი</StoreCatalogLink>
              <Link href="/info/delivery" onNavigate={close} className="flex min-h-11 items-center text-sm text-ink-2 hover:text-accent">{text.delivery}</Link>
              {(contact.phone||contact.email)&&<Link href="/info/contact" onNavigate={close} className="flex min-h-11 items-center text-sm text-ink-2 hover:text-accent">{text.contact}</Link>}
            </nav>
          </div>
        </div>
      </OverlayDialog>
    </div>
  );
}
