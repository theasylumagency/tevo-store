import type { Catalog, Product } from "../catalog/types";
import { mainImage } from "../catalog/product-media";

type Entry = { id: string; name: string; slug: string };
const entry = (p: Product): Entry => ({ id: p.id, name: p.name, slug: p.slug });

/** Compare upstream data before applying store-specific edits, promotions or price rules. */
export function compareCanonicalCatalog(current: Catalog, canonical: Catalog, localFiles: ReadonlySet<string>) {
  const active = new Map(current.products.filter(p => p.visible).map(p => [p.id, p]));
  const next = new Map(canonical.products.filter(p => p.visible).map(p => [p.id, p]));
  const retained = [...next.values()].filter(p => active.has(p.id));
  return {
    activeCount: active.size,
    canonicalCount: next.size,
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
      const main = mainImage(p);
      return !main || !localFiles.has(main.file);
    }).map(entry),
    missingMedia: [...new Set([...next.values()].flatMap(p => p.media.map(m => m.file)).filter(file => !localFiles.has(file)))].sort(),
  };
}
