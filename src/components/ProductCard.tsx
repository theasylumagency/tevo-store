import { cardIdentity, type CardDetails } from "@/lib/catalog/card-details";
import type { ProductBadges } from "@/lib/badges/model";
import { ProductBadge } from "./badges/ProductBadge";
import Link from "next/link";
import type { Product } from "@/lib/catalog";
import { mainImage } from "@/lib/catalog";
import { ProductImage } from "./ProductImage";
import { Price } from "./Price";
import { ProductChoiceActions } from "./choices/ProductChoiceActions";
import { t } from "@/i18n";
import { formatSpec, productHighlights } from "@/lib/catalog/product-presentation";
import css from "./storefront/catalog.module.css";

export function ProductCard({ p, brand, available, review, badge, facts }: {
  p: Product;
  brand: string | null;
  available: Set<string>;
  review?: boolean;
  showDetails?: boolean;
  badge?: ProductBadges;
  facts?: CardDetails;
}) {
  const img = mainImage(p);
  const details = facts?.specs ?? productHighlights(p);
  const identity = cardIdentity(p, brand);
  const description = facts?.feature ?? p.subtitle?.split("·").map(s => s.trim()).filter(s =>
    s && !p.name.includes(s) && !details.some(f => formatSpec(f) === s)).join(" · ");
  return (
    <article className={css.card} data-product-card={p.id}>
      <Link href={`/p/${p.slug}`} className={css.cardLink}>
      <ProductImage item={img} alt={p.name} available={!!img && available.has(img.file)}
                    sizes="(min-width:1280px) 290px, (min-width:1024px) 25vw, (min-width:800px) 32vw, (min-width:640px) 47vw, 94vw" className={css.photo} />
      <div className={css.cardBody}>
        <div className={css.cardIdentity} data-card-zone="identity">
        {(identity.brand || identity.model) && <span className={css.identity}>
          {identity.brand && <span className={css.brand}>{identity.brand}</span>}
          {identity.model && <span className={css.model}><span className="sr-only">მოდელი: </span>{identity.model}</span>}
        </span>}
        {badge && <ProductBadge data={badge}/>}
        <span className={css.name}>{p.name}</span>
        {description && <span className={css.subtitle}>{description}</span>}
        </div>
        <div className={css.specSlot} data-card-zone="specs">
        {details.length > 0 && <dl className={css.specs}>{details.map(s => <div key={s.key}>
          <dt>{s.label}:</dt><dd>{formatSpec(s)}</dd>
        </div>)}</dl>}
        </div>
        <div className={css.cardCommerce} data-card-zone="commerce">
        <div className={css.cardFoot}><Price price={p.price} />
          {p.availability.source !== "preview" &&
            <span className={css.availability} data-status={p.availability.status}>{t(`product.availability.${p.availability.status}`)}</span>}
        </div>
        {review && (
          <span className={css.review}>
            {p.data_quality.score}/100 · {p.data_quality.issues.length}
          </span>
        )}
        </div>
      </div>
      </Link>
      <ProductChoiceActions productId={p.id} productName={p.name} compact />
    </article>
  );
}
