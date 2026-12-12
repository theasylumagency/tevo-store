import { cardDetails } from "@/lib/catalog/card-details";
import { badgeView } from "@/lib/badges/public";
import type { Product } from "@/lib/catalog";
import { getIndex } from "@/lib/catalog";
import { getAvailableMedia } from "@/lib/media";
import { getStore } from "@/config/store";
import { ProductCard } from "./ProductCard";
import css from "./storefront/catalog.module.css";

export async function ProductGrid({ products, cols = 4 }: { products: Product[]; cols?: 3 | 4 }) {
  const [{ brands }, media, badges] = await Promise.all([getIndex(), getAvailableMedia(), badgeView()]);
  const available = new Set(media);
  const facts = cardDetails(products);
  const review = getStore().showReview;
  return (
    <div className={css.gridFrame}><ul className={css.grid} data-columns={cols}>
      {products.map((p) => (
        <li key={p.id} data-search-product={p.id}><ProductCard p={p} facts={facts.get(p.id)} badge={badges.byId.get(p.id)} brand={p.brand ? brands.get(p.brand) ?? null : null}
                     available={available} review={review} /></li>
      ))}
    </ul></div>
  );
}
