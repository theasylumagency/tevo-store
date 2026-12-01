import Link from "next/link";
import type { MediaItem, Product, Spec } from "@/lib/catalog";
import type { ProductBadges } from "@/lib/badges/model";
import { ProductBadge } from "@/components/badges/ProductBadge";
import { ProductImage } from "@/components/ProductImage";
import { Price } from "@/components/Price";
import { ProductChoiceActions } from "@/components/choices/ProductChoiceActions";
import { formatSpec } from "@/lib/catalog/product-presentation";
import { t } from "@/i18n";
import css from "./card.module.css";

/** A field card, not an alternative source of product or price data. */
export function LabProductCard({ p, brand, available, review, badge, image, details }: {
  p: Product; brand: string | null; available: Set<string>; review?: boolean; badge?: ProductBadges;
  image?: MediaItem; details: Spec[];
}) {
  return <article className={css.card} data-product-card={p.id} data-card-presentation="asylum-lab">
    <Link href={`/p/${p.slug}`} className={css.link}>
      <div className={css.identity}>
        <span>{brand || (p.model ? "მოდელი" : "ტექნიკა")}</span>
        {p.model && <span><span className="sr-only">მოდელი: </span>{p.model}</span>}
      </div>
      <ProductImage item={image} alt={p.name} available={!!image && available.has(image.file)}
        sizes="(min-width:1280px) 290px, (min-width:1024px) 25vw, (min-width:720px) 32vw, (min-width:384px) 46vw, 92vw" className={css.photo}/>
      <div className={css.body}>
        {badge && <ProductBadge data={badge}/>}
        <span className={css.name}>{p.name}</span>
        {p.subtitle && <span className={css.subtitle}>{p.subtitle}</span>}
        {details.length > 0 && <dl className={css.facts}>{details.map(s => <div key={s.key}><dt>{s.label}</dt><dd>{formatSpec(s)}</dd></div>)}</dl>}
        {review && <span className={css.review}>{p.data_quality.score}/100 · {p.data_quality.issues.length}</span>}
        <div className={css.price}>
          <Price price={p.price}/>
          <span className={css.availability} data-status={p.availability.status}>{t(`product.availability.${p.availability.status}`)}</span>
        </div>
      </div>
    </Link>
    <ProductChoiceActions productId={p.id} productName={p.name} compact/>
  </article>;
}
