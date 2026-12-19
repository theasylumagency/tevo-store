import { cardDetails } from "@/lib/catalog/card-details";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import Image, { getImageProps } from "next/image";
import { DecisionEntry } from "@/components/decisions/DecisionEntry";
import { RodoCatalogSection } from "@/presentations/rodo/CatalogSection";
import { ProductBadge } from "@/components/badges/ProductBadge";
import { toSlug, type Product } from "@/lib/catalog";
import { blockNames, initialHome, type HomePhoto } from "@/lib/homepage/model";
import { getStorefrontPresentation } from "@/config/presentation";
import { ProductCard } from "@/components/ProductCard";
import { Price } from "@/components/Price";
import { CategoryIcon, ChevronIcon } from "@/components/StoreIcons";
import { t } from "@/i18n";
import type { HomePresentationModel, HomeScreen } from "./prepare";
import foundation from "@/components/storefront/foundation.module.css";
import grid from "@/components/storefront/catalog.module.css";
import css from "./home.module.css";

type Props = { model: HomePresentationModel };

export function HomeImage({ file, options, available, priority, previewScreen, compact = false }: {
  file: string; options: HomePhoto; available: Set<string>; priority: boolean; previewScreen?: HomeScreen; compact?: boolean;
}) {
  const mobile = available.has(options.mobilePhoto) ? options.mobilePhoto : file;
  const style = { objectPosition: `${options.focalX}% ${options.focalY}%` };
  const sizes = compact ? "192px" : "(max-width: 650px) 90vw, (max-width: 1200px) 43vw, 520px";
  if (previewScreen || mobile === file) return <div className={css.photo}>
    <Image src={"/media/" + (previewScreen === "mobile" ? mobile : file)} alt="" fill preload={priority}
      sizes={sizes} className="object-contain" style={style}/>
  </div>;
  const desktopProps = getImageProps({ src: "/media/" + file, alt: "", width: 1200, height: 750, sizes }).props;
  const mobileProps = getImageProps({ src: "/media/" + mobile, alt: "", width: 800, height: 500, sizes }).props;
  return <div className={css.photo}><picture>
    <source media="(max-width: 650px)" srcSet={mobileProps.srcSet} sizes={sizes}/>
    {/* getImageProps provides the same optimized assets with browser-native art direction. */}
    <img {...desktopProps} alt="" loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"}
      className="absolute inset-0 h-full w-full object-contain" style={style}/>
  </picture></div>;
}

function CatalogLink() {
  return <Link href="/search" className={foundation.quietAction}>სრული კატალოგი<ChevronIcon size={18}/></Link>;
}

export function HomeIntroActions({ model }: Props) {
  const { doc, primaryGuide, hasIntroAction, introTarget } = model;
  return <div className={foundation.actions}>
          {hasIntroAction && <Link className={primaryGuide ? foundation.secondaryAction : foundation.primaryAction}
            href={introTarget!}>{doc.intro.target.label}<ChevronIcon size={18}/></Link>}
          {!hasIntroAction && !primaryGuide
            ? <Link href="/search" className={foundation.primaryAction}>სრული კატალოგი<ChevronIcon size={18}/></Link>
            : (introTarget !== "/search" || !hasIntroAction) && <CatalogLink />}
        </div>;
}

/** Shared choice entry and editorial daily pick; a renderer decides where they appear. */
export function HomeDailyPick({ model }: Props) {
  const { badges, primaryOffer, offer } = model;
  return badges.dayProduct && !(primaryOffer && offer?.id === badges.dayProduct.id) && <section className={css.advice} aria-label="დღის პროდუქტი">
      <div><p className={foundation.eyebrow}>დღის პროდუქტი</p><h2 className={foundation.sectionTitle}><Link href={"/p/" + badges.dayProduct.slug}>{badges.dayProduct.name}</Link></h2>
        <p className={css.adviceCopy}>{badges.byId.get(badges.dayProduct.id)?.badge?.detail}</p>
        <Link className={foundation.secondaryAction} href={"/p/" + badges.dayProduct.slug}>პროდუქტის ნახვა</Link></div>
    </section>;
}

export function HomeDecisions({ model }: Props) {
  const { entryBrands, entryTasks, contact } = model;
  return <><DecisionEntry brands={entryBrands} tasks={entryTasks} contact={contact} /><HomeDailyPick model={model}/></>;
}

/** The existing editorial block order, conditions and actions remain shared until a real experiment requires a new composition. */
export function HomeProductCards({ products, model }: { products: Product[]; model: HomePresentationModel }) {
  const { available, badges, brands, review } = model;
  const facts = cardDetails(products);
  const rodo = getStorefrontPresentation() === "rodo";
  return <div className={grid.gridFrame}><ul className={grid.grid} data-columns={4} data-home-products="" aria-label={rodo ? "პროდუქტების სია" : undefined}>
    {products.map(p => <li key={p.id}><ProductCard p={p} facts={facts.get(p.id)} badge={badges.byId.get(p.id)} available={available}
      brand={p.brand ? brands.get(p.brand) ?? p.brand : null} review={review}/></li>)}
  </ul></div>;
}
export function HomeSections({ model, afterPrimaryOffer, offerIsPageHeading = model.primaryOffer }: Props & { afterPrimaryOffer: ReactNode; offerIsPageHeading?: boolean }) {
  const { doc, offer, picks, seasonal, popular, sections, available, categories, categoryPhotos, badges,
    primaryOffer, previewScreen, offerPhoto, adviceHref, selectedServices } = model;
  const rodo = getStorefrontPresentation() === "rodo";

  const CatalogSection = rodo ? RodoCatalogSection : "section";

  return <>{sections.map(({ key, fallback }) => {
      if (key === "catalog") return <CatalogSection key={key} id="catalog" aria-labelledby="home-catalog-title" data-home-block={key} className={css.section}>
        <div className={css.sectionHead}><h2 id="home-catalog-title" className={foundation.sectionTitle}>{doc.catalogTitle.trim() || initialHome().catalogTitle}</h2>
          {!rodo && doc.categoryIds.length > 0 && <Link href="/search" className={foundation.quietAction}>ყველა კატეგორია<ChevronIcon size={18}/></Link>}
        </div>
        {categories.length ? <div className={css.categories} data-home-category-grid="">{categories.map(c => <Link key={c.id} href={"/catalog/" + c.slug} className={css.category}
          data-category-photo={rodo && categoryPhotos[c.id] ? (categoryPhotos[c.id].editorial ? "editorial" : "catalog") : undefined}>
          {rodo && categoryPhotos[c.id] && <span data-category-media="" aria-hidden="true">
            <Image src={"/media/" + categoryPhotos[c.id].file} alt="" fill sizes="(max-width: 650px) 46vw, (max-width: 1200px) 24vw, 320px"/>
          </span>}
          <span className={css.categoryIcon}><CategoryIcon category={c.id} size={26}/></span>
          <h3>{c.name}</h3>
          <p className={css.categoryTypes}>{(model.childCategories[c.id]?.length ? model.childCategories[c.id] : c.types).slice(0, 3).map(item => item.name).join(" · ")}</p>
          <span className={css.cardFoot}><span>{c.count} პროდუქტი</span><ChevronIcon size={18}/></span>
        </Link>)}</div> : model.hasProducts ? <Link href="/search" className={foundation.quietAction}>სრული კატალოგი<ChevronIcon size={18}/></Link> : <div className={foundation.state}>
          <h3 className={foundation.stateTitle}>პროდუქტები ჯერ არ ჩანს</h3>
          <p className={foundation.stateCopy}>გთხოვ, მოგვიანებით სცადო ან დაგვიკავშირდე პროდუქტის შესარჩევად.</p>
          <Link href="/info/contact" className={foundation.secondaryAction}>დაგვიკავშირდი</Link>
        </div>}
      </CatalogSection>;
      if (key === "offer" && offer) {
        const photo = offerPhoto;
        const Heading = offerIsPageHeading ? "h1" : "h2";
        return <Fragment key={key}><section aria-labelledby="home-offer-title" className={css.offer} data-home-block={key} data-photo={!!photo}>
          <div className={css.heroCopy}><p className={foundation.eyebrow}>{doc.offer.title.trim() || blockNames.offer}</p>
            <Heading id="home-offer-title" className={offerIsPageHeading ? foundation.pageTitle : foundation.sectionTitle}>{offer.name}</Heading>
            {badges.byId.has(offer.id) && <ProductBadge data={badges.byId.get(offer.id)!} detailed/>}
            {doc.offer.text && <p className={foundation.lead}>{doc.offer.text}</p>}
            <div className={css.offerPrice}><Price price={offer.price} size="lg"/></div>
            <p className={css.availability}>{t(`product.availability.${offer.availability.status}`)}</p>
            <div className={foundation.actions}>
              <Link className={primaryOffer ? foundation.primaryAction : foundation.secondaryAction} href={"/p/" + offer.slug}>პროდუქტის ნახვა<ChevronIcon size={18}/></Link>
              {primaryOffer && (rodo ? <a href="#catalog" className={foundation.quietAction}>სრული კატალოგი<ChevronIcon size={18}/></a> : <CatalogLink />)}
            </div>
          </div>
          {photo && <HomeImage file={photo} options={doc.offer} available={available} priority={offerIsPageHeading} previewScreen={previewScreen}/>}
        </section>{primaryOffer && afterPrimaryOffer}</Fragment>;
      }
      if (key === "seasonal" && !badges.seasonOpen) return null;
      if (key === "guide") return null; // folded into the permanent entry shortcuts
      if (key === "picks" || key === "seasonal" || key === "popular") {
        const collection = key === "popular" ? null : doc[key];
        const products = key === "picks" ? picks : key === "seasonal" ? seasonal : popular;
        return <section key={key} aria-labelledby={`home-${key}-title`} data-home-block={key} className={css.section}><div className={css.sectionHead}>
          <h2 id={`home-${key}-title`} className={foundation.sectionTitle}>{fallback ? blockNames.picks : collection ? collection.title.trim() || blockNames[key] : doc.popularTitle.trim() || blockNames.popular}</h2>
          {collection?.mode === "type" && products.length > 0 && <Link className={foundation.quietAction} href={"/catalog/" + toSlug(products[0].category) + "/" + toSlug(products[0].product_type) +
            (collection.sort === "price_asc" || collection.sort === "price_desc" ? "?sort=" + collection.sort : "")}>
            {collection.onlyInStock || collection.sort === "offers" ? "ამ ტიპის პროდუქტები" : "ყველას ნახვა"}
            <ChevronIcon size={18}/>
          </Link>}
        </div>
          {collection?.text && <p className={css.sectionCopy}>{collection.text}</p>}
          {key === "popular" && <p className={css.sectionCopy}>ბოლო 30 დღის დადასტურებული, გადახდილი შეკვეთების მიხედვით.</p>}
          {<HomeProductCards products={rodo ? products.slice(0,4) : products} model={model}/>}</section>;
      }
      if (key === "advice") {
        const href = adviceHref;
        return href && <section key={key} aria-labelledby="home-advice-title" data-home-block={key} className={css.advice}><div>
          <p className={foundation.eyebrow}>რჩევა არჩევისთვის</p><h2 id="home-advice-title" className={foundation.sectionTitle}>{doc.advice.title}</h2>
          <p className={css.adviceCopy}>{doc.advice.text}</p>
          <Link className={foundation.secondaryAction} href={href}>{doc.advice.target.label.trim() || "პროდუქტების ნახვა"}<ChevronIcon size={18}/></Link>
        </div></section>;
      }
      if (key === "service") {
        const selected = selectedServices;
        return selected.length > 0 && <section key={key} aria-labelledby="home-service-title" data-home-block={key} className={css.section}>
          <div className={css.sectionHead}><h2 id="home-service-title" className={foundation.sectionTitle}>{doc.service.title.trim() || initialHome().service.title}</h2></div>
          <div className={css.services}>{selected.map(item => <Link href={item.href} className={css.service} key={item.id}>
            <h3>{item.title}</h3><p>{item.text}</p>
            <span className={css.cardFoot}><span>დეტალების ნახვა</span><ChevronIcon size={18}/></span>
          </Link>)}</div>
        </section>;
      }
      return null;
    })}</>;
}
