import "server-only";
import { getStorefrontPresentation } from "@/config/presentation";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { connection } from "next/server";
import { resolveSales } from "./sale-model";
import { readSaleSnapshot } from "./published";
import type { Catalog, Category, Product, ProductType, RelationType } from "./types";

export * from "./types";

export const toSlug = (id: string) => id.toLowerCase().replace(/_/g, "-");
export const fromSlug = (slug: string) => slug.toUpperCase().replace(/-/g, "_");

/** Whole catalog, cached. Everything else derives from it. */
export async function cachedSaleSnapshot() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalog");   // POST /api/revalidate refreshes it without a rebuild
  const snapshot = await readSaleSnapshot();
  const now = Date.now();
  const expired = Object.entries(snapshot.windows).filter(([, sale]) => sale.end <= now);
  if (!expired.length) return snapshot;
  const windows = { ...snapshot.windows };
  let version = Date.parse(snapshot.catalog.generated_at);
  for (const [id, sale] of expired) { delete windows[id]; version = Math.max(version, sale.end); }
  return { catalog: { ...snapshot.catalog, generated_at: new Date(version).toISOString() }, windows };
}

export const getCatalog = cache(async (): Promise<Catalog> => {
  // A snapshot with no active windows during the build can acquire a sale later.
  // Keep price-bearing content request-time even in that case. The underlying
  // tagged catalog remains cached, and identity/metadata can still prerender.
  await connection();
  const snapshot = await cachedSaleSnapshot();
  const catalog=resolveSales(snapshot, Date.now());
  if (getStorefrontPresentation()!=="agrotrade") return catalog;
  // Keep the legacy feed intact and correct this transliterated feature in the storefront.
  const typo="damcavi dugiT";
  return {...catalog,products:catalog.products.map(p=>p.model==="177N" && p.features?.some(f=>f.includes(typo)) ?
    {...p,features:p.features.map(f=>f.replace(typo,"დამცავი რკალით"))} : p)};
});

export interface CatalogIndex {
  catalog: Catalog;
  byId: Map<string, Product>;
  bySlug: Map<string, Product>;
  types: Map<string, ProductType>;
  categories: Map<string, Category>;
  brands: Map<string, string>;
  visible: Product[];
}

// Reuse each resolved snapshot without aliasing a timed price to a different snapshot.
const indexes = new WeakMap<Catalog, CatalogIndex>();

export async function getIndex(): Promise<CatalogIndex> {
  const catalog = await getCatalog();
  return indexCatalog(catalog);
}

export function indexCatalog(catalog: Catalog): CatalogIndex {
  const existing = indexes.get(catalog);
  if (existing) return existing;
  const index: CatalogIndex = {
    catalog,
    byId: new Map(catalog.products.map((p) => [p.id, p])),
    bySlug: new Map(catalog.products.map((p) => [p.slug, p])),
    types: new Map(catalog.product_types.map((t) => [t.id, t])),
    categories: new Map(catalog.categories.map((c) => [c.id, c])),
    brands: new Map(catalog.brands.map((b) => [b.id, b.name])),
    visible: catalog.products.filter((p) => p.visible),
  };
  indexes.set(catalog, index);
  return index;
}

// Navigation, metadata and static paths use only identity and taxonomy.
export async function getUnpricedIndex() {
  return indexCatalog((await cachedSaleSnapshot()).catalog);
}
export async function getNavigation() {
  const { catalog, visible, types } = await getUnpricedIndex();
  return catalog.categories
    .map((c) => ({
      ...c,
      slug: toSlug(c.id),
      count: visible.filter((p) => p.category === c.id).length,
      types: c.product_types
        .map((t) => ({
          id: t,
          slug: toSlug(t),
          name: types.get(t)?.name_plural ?? t,
          count: visible.filter((p) => p.product_type === t).length,
        }))
        .filter((t) => t.count > 0),
    }))
    .filter((c) => c.count > 0);
}

export async function getProductBySlug(slug: string) {
  const { bySlug } = await getIndex();
  const p = bySlug.get(slug);
  return p && p.visible ? p : undefined;
}

export const RELATION_ORDER: RelationType[] = ["variant", "spare_part", "accessory", "consumable", "fits", "same_size"];

export async function getRelated(product: Product, perGroup = 8) {
  const { byId } = await getIndex();
  const groups = new Map<RelationType, Product[]>();
  for (const r of product.relations) {
    const target = byId.get(r.product_id);
    if (!target || !target.visible) continue;
    const list = groups.get(r.type) ?? [];
    if (list.length < perGroup && !list.some((x) => x.id === target.id)) list.push(target);
    groups.set(r.type, list);
  }
  return RELATION_ORDER.filter((t) => groups.get(t)?.length).map((t) => ({ type: t, products: groups.get(t)! }));
}

export async function brandName(id: string | null) {
  if (!id) return null;
  return (await getIndex()).brands.get(id) ?? id;
}

export function spec(p: Product, key: string) {
  return p.specs.find((s) => s.key === key);
}

export { mainImage } from "./product-media";
