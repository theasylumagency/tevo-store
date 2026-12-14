import Link from "next/link";
import { getStorefrontPresentation } from "@/config/presentation";
import { StoreCatalogLink } from "./storefront/StoreCatalogLink";
import { isShowcaseCatalog } from "@/lib/catalog/types";
import { getStore } from "@/config/store";
import { getIndex } from "@/lib/catalog";
import { applyQuery, buildFacets, facetValues, getSearchResult, parseQuery, type SearchParams } from "@/lib/catalog/filters";
import { activeFilterCount, listingHref, withoutFilters, type FacetRecord } from "@/lib/catalog/filter-state";
import type { Product, ProductType } from "@/lib/catalog";
import { t } from "@/i18n";
import { SearchObservation } from "./analytics/SearchObservation";
import { PickerLink } from "@/presentations/agrotrade/FarmerPaths";
import { plotFromSearch } from "@/presentations/agrotrade/search-plot";
import { describesPlot, partsQuery, workGuide } from "@/lib/catalog/agrotrade-search";
import { decisionTasks } from "@/lib/decisions/tasks";
import { comparisonHref, MAX_COMPARE } from "@/lib/choices/types";
import { intentLabel } from "@/lib/catalog/search-intent";
import { Filters } from "./Filters";
import { ProductGrid } from "./ProductGrid";
import { DecisionSignals } from "./analytics/DecisionSignals";
import { DecisionFeedback } from "./analytics/DecisionFeedback";
import { searchSignals } from "@/lib/analytics/model";
import ui from "./storefront/foundation.module.css";
import css from "./storefront/catalog.module.css";

/** Reads URL state within Suspense; the product grid stays server rendered. */
export async function Listing({ base, types, pathname, searchParams }: {
  base: Product[]; types: ProductType[]; pathname: string; searchParams: Promise<SearchParams>;
}) {
  const [{ catalog, brands }, params] = await Promise.all([getIndex(), searchParams]);
  const stockFilter = getStore().id === "agrotrade" && isShowcaseCatalog(catalog) && !catalog.source.preview;
  const agrotrade = getStorefrontPresentation() === "agrotrade";
  const query = parseQuery(params, catalog, stockFilter);
  if (agrotrade && pathname === "/search") query.agrotrade = true;
  const search = getSearchResult(base, query, catalog);
  const products = applyQuery(base, query, catalog);
  const facets = buildFacets(base, types, query, catalog, brands, stockFilter);
  const ids = new Set(search.products.map(({ item }) => item.id));
  const searched = base.filter((product) => ids.has(product.id));
  const availableTypes = catalog.product_types.filter((type) => searched.some((product) => product.product_type === type.id));
  // Mobile drafts can change type before navigation. Send only the facet definitions and
  // values needed to show that type's controls immediately, keeping the catalog server-side.
  const typeFacets = Object.fromEntries(availableTypes.map((type) => [type.id,
    buildFacets(searched.filter((product) => product.product_type === type.id), [type],
      { filters: {}, sort: "default" }, catalog, brands)
      .filter((facet) => !["type", "brand", "price"].includes(facet.key)),
  ]));
  const keys = [...new Set(["type", "brand", ...facets.map((facet) => facet.key),
    ...Object.values(typeFacets).flatMap((group) => group.map((facet) => facet.key)),
    ...Object.keys(query.filters)])].filter((key) => key !== "price");
  const records: FacetRecord[] = searched.map((product) => ({
    id: product.id,
    price: product.price.promo ?? product.price.base,
    values: Object.fromEntries(keys.map((key) => [key, facetValues(product, key)])),
  }));
  const filtered = activeFilterCount(query) > 0;
  const clearHref = listingHref(pathname, withoutFilters(query));
  const corrections = query.q && search.correction && search.correction.toLowerCase() !== query.q.toLowerCase();
  const isSearch = pathname === "/search" && Boolean(query.q);
  const viewKey = listingHref(pathname, query);
  const showGuide = agrotrade && isSearch && !query.exact;
  const guide = showGuide && search.total ? workGuide(search.intent, availableTypes.length === 1 ? availableTypes[0].id : undefined) : undefined;
  const plot = showGuide && (guide?.href === "/choose/plot" || (describesPlot(query.q!) && !search.intent))
    && base.some(p=>p.product_type==="MOTOBLOCK");
  const part = showGuide ? partsQuery(query.q!) : undefined;

  return (
    <>
      {isSearch ? <DecisionSignals key={viewKey} events={searchSignals(search.total, products.length, Boolean(corrections))} />
        : filtered && !products.length ? <DecisionSignals key={viewKey} events={["catalog_filtered_empty"]} /> : null}
      {isSearch && query.q && <SearchObservation query={query.q}
        method={search.namedType ? "named-type" : search.recognized ? (query.guess ? "model/recognized" : "recognized") : search.intent ? (query.meaning ? "model/" : "") + search.intent : corrections ? "corrected" : search.total ? "direct" : "empty"}
        count={products.length} shown={products.slice(0, 12).map(p => p.id)} />}
      {showGuide && (guide || plot || part || search.intent === "parts") && <div className={ui.actions} style={{marginBottom:"1rem"}}>
        {part || search.intent === "parts"
          ? <PickerLink equipment code={part?.model} className={ui.secondaryAction}>იპოვე ნაწილი მოდელის მიხედვით</PickerLink>
          : plot ? <Link href={plotFromSearch(query.q!)} className={ui.secondaryAction}>შერჩევა ნაკვეთის მიხედვით</Link>
          : guide && <Link href={guide.href} className={ui.secondaryAction}>{guide.label}</Link>}
      </div>}
      {isSearch && search.namedType && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-line p-3 text-sm">
        <span>ნაპოვნია კატეგორია · <strong>{search.namedType.type.label}</strong></span>
        {search.recognized?.missingBrand && <span>{search.recognized.missingBrand.label}-ის {search.namedType.type.label.toLowerCase()} არ გვაქვს. ქვემოთ ყველა ვარიანტია.</span>}
        {search.namedType.brand && <Link className={ui.secondaryAction} href={search.namedType.brand.href}>
          შესაძლოა {search.namedType.brand.label} იგულისხმე?</Link>}
        <Link className="text-accent underline" href={listingHref(pathname, { ...query, exact: true })}>მხოლოდ ჩემი სიტყვებით ძებნა</Link>
      </div>}
      {isSearch && !search.namedType && search.recognized && <div role="status" className="mb-4 rounded-xl border border-line p-3 text-sm">
        <p>{search.recognized.brand && !search.recognized.brand.certain ? "ვფიქრობთ, გულისხმობ" : "გავიგეთ"} · <strong>
          {[search.recognized.brand?.label, search.recognized.type?.label].filter(Boolean).join(" · ")}</strong></p>
        {search.recognized.brand && !search.recognized.type && search.recognized.brand.types.length > 0 && <p className="mt-1 text-ink-2">
          {search.recognized.brand.label} ჩვენს კატალოგში: {search.recognized.brand.types.slice(0, 4).join(", ")}
          {search.recognized.brand.types.length > 4 ? " და სხვა" : ""}.</p>}
        <Link className="mt-1 inline-block text-accent underline" href={listingHref(pathname, { ...query, exact: true })}>მხოლოდ ჩემი სიტყვებით ძებნა</Link>
      </div>}
      {isSearch && search.intent && <div className="mb-4 rounded-xl border border-line p-3 text-sm">
        <p className="font-semibold">{agrotrade && search.intent === "grass" ? "ბალახის თიბვა" : intentLabel(search.intent)}</p>
        {search.intent === "compare" && <p>{products.length
          ? "ეს ვარიანტები ნახე ძიებამდე. შეადარე მათი ფასი და გამოქვეყნებული მახასიათებლები."
          : "რომელ მოდელებს ადარებ? ჩაწერე მოდელი ან აირჩიე პროდუქტები კატალოგში."}</p>}
        {search.intent === "compare" && products.length > 1 && <div className="my-2 flex flex-wrap items-center gap-3">
          <span>რის მიხედვით შევადაროთ?</span>
          <Link className={ui.secondaryAction} href={listingHref(pathname, { ...query, sort: "price_asc" })}>ფასით</Link>
          {products.length <= MAX_COMPARE && availableTypes.length === 1
            ? <Link className={ui.secondaryAction} href={comparisonHref(products.map(p => p.id))}>მახასიათებლებით</Link>
            : <span>მახასიათებლების შესადარებლად ბარათებზე მონიშნე შენთვის საინტერესო მოდელები.</span>}
        </div>}
        <Link href={listingHref(pathname, { ...query, exact: true })} className="text-accent underline">მხოლოდ ჩემი სიტყვებით ძებნა</Link>
      </div>}
      {corrections && <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/15 bg-accent-soft px-5 py-4 text-sm">
        <p className="text-ink">{t("search.corrected")} <Link href={listingHref(pathname, { ...query, q: search.correction!, exact: undefined })} className="font-semibold text-accent underline underline-offset-4">„{search.correction}“</Link></p>
        <Link href={listingHref(pathname, { ...query, exact: true })} className="inline-flex min-h-11 items-center text-ink-2 underline underline-offset-4 hover:text-ink">{t("search.original", { q: query.q! })}</Link>
      </div>}
      {query.exact && query.q && <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-2"><p>{t("search.exact_mode")}</p><Link href={listingHref(pathname, { ...query, exact: undefined })} className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4">{t("search.allow_correction")}</Link></div>}
      <Filters key={pathname} facets={facets} typeFacets={typeFacets}
        defaultType={availableTypes.length === 1 ? availableTypes[0].id : undefined}
        records={records} pathname={pathname} query={query} resultCount={products.length}>
        {products.length ? <ProductGrid products={products} cols={3} /> : (
          <div className={ui.state}>
            <div className={css.emptyIcon}><svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg></div>
            <h2 className={ui.stateTitle}>{t(query.q && !search.total ? "search.no_results_title" : "listing.empty_title")}</h2>
            <p className={ui.stateCopy}>{query.q ? (search.total ? t("search.no_results_filters") : t("search.no_results_query", { q: query.q })) : t("listing.empty_help")}</p>
            {isSearch && !search.total && !query.exact && !search.intent && <div className="my-4">
              <p className="font-semibold">რა სამუშაოს გეგმავ?</p>
              <div className="mt-2 flex flex-wrap gap-2">{decisionTasks(agrotrade).filter(task => task.types.some(id => base.some(p => p.product_type === id))).map(task =>
                agrotrade && task.id === "parts" ? <PickerLink key={task.id} equipment className={ui.secondaryAction}>ნაწილის პოვნა</PickerLink> :
                <Link key={task.id} href={agrotrade && task.id === "soil" ? "/choose/plot" : "/choose/" + task.id + "#task-products"} className={ui.secondaryAction}>{task.title}</Link>)}</div>
            </div>}
            <div className={ui.actions}>
              {filtered && <Link href={clearHref} className={ui.primaryAction}>{t("listing.reset")}</Link>}
              {query.q && (agrotrade ? <a href="#agrotrade-search" className={filtered ? ui.secondaryAction : ui.primaryAction}>{t("search.edit")}</a> : getStorefrontPresentation() === "rodo"
                ? <a href="#rodo-search-query" className={filtered ? ui.secondaryAction : ui.primaryAction}>{t("search.edit")}</a>
                : <Link href="/search" className={filtered ? ui.secondaryAction : ui.primaryAction}>{t("search.edit")}</Link>)}
              <StoreCatalogLink className={filtered || query.q ? ui.quietAction : ui.primaryAction}>{t("search.catalog")}</StoreCatalogLink>
              {agrotrade && isSearch && !search.total && <Link href="/info/contact" className={ui.secondaryAction}>დაუკავშირდი მაღაზიას</Link>}
              {!agrotrade && pathname === "/search" && query.q && <Link href="/choose" className={ui.quietAction}>სცადე არჩევა სამუშაოს მიხედვით</Link>}
            </div>
          </div>
        )}
      </Filters>
      {isSearch && <DecisionFeedback key={viewKey} area="search" />}
    </>
  );
}

export function ListingSkeleton() {
  return (
    <div aria-label={t("filters.updating")} aria-busy="true" className="grid gap-7 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-8">
      <div className="hidden h-[34rem] animate-pulse rounded-2xl bg-line/40 motion-reduce:animate-none lg:block" />
      <div><div className="mb-5 h-[76px] animate-pulse rounded-2xl bg-line/40 motion-reduce:animate-none" /><div className={css.gridFrame}><div className={css.grid} data-columns="3">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="aspect-[3/5] animate-pulse rounded-2xl bg-line/40 motion-reduce:animate-none" />)}</div></div></div>
    </div>
  );
}
