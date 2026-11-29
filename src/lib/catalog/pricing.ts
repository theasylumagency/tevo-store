import { effectivePrice, type PriceOrigin, type PriceRule } from "./publication";
import { saleAllowed, salePrice, type SaleWindows } from "./sale-model";
import type { Catalog, Product } from "./types";

type Price = Product["price"];
export function samePrice(a: Price | undefined, b: Price | undefined) {
  return a?.base === b?.base && a?.promo === b?.promo;
}

export function pricingImpact(
  row: { source: Catalog; published: Catalog; pricing: Record<string, PriceOrigin>; saleWindows?: SaleWindows },
  proposed: PriceRule | null,
) {
  const now = Date.now();
  const sources = new Map(row.source.products.map(p => [p.id, p]));
  return row.published.products.map(product => {
    const original = sources.get(product.id)!;
    const source = original.price;
    const applied = row.pricing[product.id];
    const exception = applied.origin === "product";
    const revised = effectivePrice(source, exception ? applied.rule : proposed);
    const window = row.saleWindows?.[product.id];
    const before = salePrice(product.price, window, now);
    const after = window && saleAllowed(window.amount, original, { ...product, price: revised })
      ? salePrice(revised, window, now) : revised;
    return { id: product.id, name: product.name, visible: product.visible, exception,
      promotion: before.promo !== null, source, before, after,
      changed: !samePrice(before, after) };
  });
}
