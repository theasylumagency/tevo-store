import { canonicalActivationIds, type Catalog, type Product } from "../catalog/types";
import { mainImage } from "../catalog/product-media";

type Entry = { id: string; name: string; slug: string };
const entry = (p: Product): Entry => ({ id: p.id, name: p.name, slug: p.slug });

/** Compare upstream data before applying store-specific edits, promotions or price rules. */
export function compareCanonicalCatalog(current: Catalog, canonical: Catalog, localFiles: ReadonlySet<string>) {
  const active = new Map(current.products.filter(p => p.visible).map(p => [p.id, p]));
  const next = new Map(canonical.products.filter(p => p.visible).map(p => [p.id, p]));
  const retained = [...next.values()].filter(p => active.has(p.id));
  const bySlug = new Map([...active.values()].map(p=>[p.slug,p.id]));
  const deliveryFiles = (p: Product) => p.canonical_gallery ?? p.media;
  return {
    activeCount: active.size,
    activeCanonicalCount: [...active.values()].filter(p=>p.catalog_origin==="canonical").length,
    legacyCount: [...active.values()].filter(p=>p.catalog_origin!=="canonical").length,
    activatedCount: canonicalActivationIds(current).length,
    activatedUnavailable: canonicalActivationIds(current).filter(id=>active.get(id)?.catalog_origin!=="canonical").length,
    canonicalCount: next.size,
    nativeCount: [...next.values()].filter(p=>p.legacy_wp_id===null && /^p-[a-f0-9]{32}$/.test(p.id)).length,
    missingDeliveryPlan: [...next.values()].filter(p=>!p.canonical_gallery?.length).map(entry),
    slugConflicts: [...next.values()].filter(p=>bySlug.has(p.slug) && bySlug.get(p.slug)!==p.id).map(entry),
    retainedCount: retained.length,
    absent: [...active.values()].filter(p => !next.has(p.id)).map(entry),
    added: [...next.values()].filter(p => !active.has(p.id)).map(entry),
    changedSlugs: retained.flatMap(p => {
      const before = active.get(p.id)!;
      return before.slug === p.slug ? [] : [{ ...entry(p), before: before.slug }];
    }),
    changedPrices: retained.flatMap(p => {
      const before = active.get(p.id)!.price.base;
      return before === p.price.base ? [] : [{ ...entry(p), before, after: p.price.base }];
    }),
    missingPrice: [...next.values()].filter(p => p.price.base === null).map(entry),
    stockUnconfirmed: [...next.values()].filter(p => p.availability.status === "confirm_with_store").map(entry),
    missingMain: [...next.values()].filter(p => {
      const main = mainImage({...p,media:deliveryFiles(p)});
      return !main || !localFiles.has(main.file);
    }).map(entry),
    missingMedia: [...new Set([...next.values()].flatMap(p => deliveryFiles(p).map(m => m.file)).filter(file => !localFiles.has(file)))].sort(),
  };
}
