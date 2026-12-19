import { categoryIdsInTree } from "../catalog/category-tree";
import type { Catalog, Product } from "../catalog/types";
import { initialHome, newRodoGroup, type HomeDocument, type RodoGroup } from "./model";
import { genuineOffer, homeEligible, homePrice } from "./selection";

const slug = (id: string) => id.toLowerCase().replace(/_/g, "-");

/** Existing picks are retained until an administrator saves explicit v3 groups. */
export function effectiveRodoGroups(doc: HomeDocument): RodoGroup[] {
  if (doc.rodoGroups.length) return doc.rodoGroups;
  const p = doc.picks;
  return [{ ...newRodoGroup("legacy-picks", p.type || "MOTOBLOCK"),
    title: p.title === initialHome().picks.title ? "" : p.title,
    text: p.text, source: p.mode === "manual" ? "manual" : "type",
    ids: p.ids.slice(0, 4), sort: p.sort, onlyInStock: p.onlyInStock }];
}

export interface RodoGroupView {
  id: string; title: string; text: string; products: Product[]; href: string | null;
  source: RodoGroup["source"] | "fallback"; fallback: boolean;
}

function resolveGroup(group: RodoGroup, catalog: Catalog, sales: string[], used: Set<string>): RodoGroupView {
  const visible = catalog.products.filter(p => p.visible && !used.has(p.id) &&
    (!group.onlyInStock || (homeEligible(p) && ["in_stock", "low_stock"].includes(p.availability.status))) &&
    (group.sort !== "offers" || genuineOffer(p)));
  const byId = new Map(visible.map(p => [p.id, p]));
  const type = catalog.product_types.find(t => t.id === group.value);
  const category = catalog.categories.find(c => c.id === group.value);
  const scope = category && categoryIdsInTree(catalog.categories, category.id);
  let matches = group.source === "manual" ? group.ids.flatMap(id => byId.get(id) ?? [])
    : group.source === "type" ? visible.filter(p => p.product_type === group.value)
    : group.source === "category" ? visible.filter(p => scope?.has(p.category))
    : group.source === "offers" ? visible.filter(genuineOffer)
    : [...new Set(sales)].flatMap(id => { const p = byId.get(id); return p ? [p] : []; });
  if (group.source !== "manual" && group.source !== "sales") {
    if (group.sort === "price_asc" || group.sort === "price_desc") {
      const direction = group.sort === "price_asc" ? 1 : -1;
      matches = matches.toSorted((a,b) => Number(homePrice(a) === null) - Number(homePrice(b) === null) ||
        direction * ((homePrice(a) ?? 0) - (homePrice(b) ?? 0)) || a.id.localeCompare(b.id));
    } else matches = matches.toSorted((a,b) => Number(homeEligible(b)) - Number(homeEligible(a)));
  }
  const defaultTitle = group.source === "type" ? type?.name_plural : group.source === "category" ? category?.name
    : group.source === "offers" ? "მოქმედი აქციები" : group.source === "sales" ? "ყველაზე გაყიდვადი" : "ჩვენი შერჩევა";
  const listing = group.source === "type" && type ? "/catalog/" + slug(type.category) + "/" + slug(type.id)
    : group.source === "category" && category ? "/catalog/" + slug(category.id) : null;
  // The listing supports price sorting, but cannot reproduce offer-only or stock-only shelves.
  const sort = group.sort === "price_asc" || group.sort === "price_desc" ? "?sort=" + group.sort : "";
  const href = listing && !group.onlyInStock && group.sort !== "offers" ? listing + sort : null;
  return { id: group.id, title: group.title.trim() || defaultTitle || "პროდუქტები", text: group.text,
    products: matches.slice(0, 4), href, source: group.source, fallback: false };
}

/** No fabricated popularity and no duplicate cards across configured groups.
 * A browsing shelf can show unknown stock/price honestly; offers remain eligible-only. */
export function selectRodoGroups(doc: HomeDocument, catalog: Catalog, sales: string[]): RodoGroupView[] {
  const used = new Set<string>();
  const views: RodoGroupView[] = [];
  for (const group of effectiveRodoGroups(doc)) {
    const view = resolveGroup(group, catalog, sales, used);
    if (!view.products.length) continue;
    views.push(view);
    view.products.forEach(p => used.add(p.id));
  }
  if (views.length) return views;
  const defaultView = resolveGroup(newRodoGroup("rodo-fallback"), catalog, [], used);
  if (defaultView.products.length) return [{ ...defaultView, fallback: true, source: "fallback" }];
  return [{ id: "rodo-fallback", title: "კატალოგიდან", text: "", href: null, fallback: true,
    source: "fallback", products: catalog.products.filter(p => p.visible).slice(0,4) }];
}

/** Placeholder for the future "ახლა ნახულობენ" shelf near the close of the page.
 * Extra configured groups take this place; otherwise ATVs, never repeating the opening shelf. */
export const RODO_CLOSING_FALLBACK_TYPE = "ATV";
export function selectRodoClosingGroups(doc: HomeDocument, catalog: Catalog, opening: RodoGroupView[]): RodoGroupView[] {
  if (opening.length > 1) return opening.slice(1);
  const used = new Set(opening.flatMap(view => view.products.map(p => p.id)));
  const view = resolveGroup(newRodoGroup("rodo-closing-fallback", RODO_CLOSING_FALLBACK_TYPE), catalog, [], used);
  return view.products.length ? [{ ...view, fallback: true }] : [];
}
