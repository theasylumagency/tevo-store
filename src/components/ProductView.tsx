import { hasStaffReservations, isShowcaseCatalog } from "@/lib/catalog/types";
import { ProductBadge } from "./badges/ProductBadge";
import { badgeView } from "@/lib/badges/public";
import Link from "next/link";
import { brandName, getIndex, type Product, getRelated, toSlug } from "@/lib/catalog";
import { getAvailableMedia } from "@/lib/media";
import { getStoreProfile } from "@/lib/settings";
import { formatPrice } from "@/lib/format";
import { productImages, productHighlights, formatSpec } from "@/lib/catalog/product-presentation";
import { productCompatibility } from "@/lib/catalog/compatibility";
import { Breadcrumbs } from "@/components/Header";
import { Gallery } from "@/components/Gallery";
import { Price } from "@/components/Price";
import { Description, ReviewPanel, SpecTable } from "@/components/ProductDetails";
import { DescriptionVisibility } from "@/components/DescriptionVisibility";
import { DecisionSignals } from "@/components/analytics/DecisionSignals";
import { DecisionFeedback } from "@/components/analytics/DecisionFeedback";
import { tasksForType } from "@/lib/decisions/tasks";
import { ProductGrid } from "@/components/ProductGrid";
import { AddToCart } from "@/components/cart/AddToCart";
import { ProductChoiceActions } from "@/components/choices/ProductChoiceActions";
import { Compatibility, RelatedProductContext } from "@/components/Compatibility";
import { t, type MessageKey } from "@/i18n";
import { productCopy } from "@/i18n/product";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbLd, productLd } from "@/lib/structured-data";
import ui from "./storefront/foundation.module.css";
import styles from "./product.module.css";
import { getStorefrontPresentation } from "@/config/presentation";
import { LabProductOverview } from "@/presentations/asylum-lab/Product";
import lab from "@/presentations/asylum-lab/product.module.css";
import theme from "@/presentations/asylum-lab/theme.module.css";

export async function ProductView({ product: p, preview = false }: { product: Product; preview?: boolean }) {
  const [{ catalog, types, categories }, media, related, brand, store, badges] = await Promise.all([
    getIndex(), getAvailableMedia(), getRelated(p), brandName(p.brand), getStoreProfile(), preview ? null : badgeView(),
  ]);
  const images = productImages(p.media, new Set(media));
  const type = types.get(p.product_type)!;
  const cat = categories.get(p.category)!;
  const typeHref = `/catalog/${toSlug(cat.id)}/${toSlug(type.id)}`;
  const code = p.codes.supplier ?? p.codes.ean;
  const crumbs = [
    { href: "/", label: t("nav.home") },
    { href: `/catalog/${toSlug(cat.id)}`, label: cat.name },
    { href: typeHref, label: type.name_plural },
    { label: p.name },
  ];
  const unavailable = p.availability.status === "out_of_stock";
  const stockPending = p.availability.status === "confirm_with_store";
  const noPrice = p.price.base === null;
  const showcase = isShowcaseCatalog(catalog);
  const purchaseBlocked = (showcase && (!hasStaffReservations(catalog) || !p.availability.available_to_sell)) || unavailable || stockPending || noPrice;
  const highlights = productHighlights(p, 2);
  const compatibility = productCompatibility(p, catalog);
  const tasks = tasksForType(p.product_type).filter(task=>task.id!=="parts");
  const Title = preview ? "h2" : "h1";
  const presentation = getStorefrontPresentation();
  const isLab = presentation === "asylum-lab";

  // Resolve commerce facts once; the chosen presentation only composes these slots.
  const heading = (<header className={styles.heading + (isLab ? " " + lab.heading + " " + theme.dark : "")}>
          {isLab && <p className={lab.index}>EQUIPMENT / DATA SHEET</p>}
          <div className={styles.identity}>
            {brand && <p className={ui.eyebrow}>{brand}</p>}
            {p.model && <p>{t("product.model")}: <span>{p.model}</span></p>}
          </div>
          {badges?.byId.has(p.id) && <ProductBadge data={badges.byId.get(p.id)!} detailed/>}
          <Title className={ui.pageTitle}>{p.name}</Title>
          {p.subtitle && <p className={ui.lead}>{p.subtitle}</p>}
          {code && <p className={styles.code}>{t("product.code")}: <span>{code}</span></p>}
          {isLab && !preview && <nav className={lab.jumps} aria-label="პროდუქტის ინფორმაცია"><a href="#product-specifications">ტექნიკური მონაცემები ↘</a><a href="#product-choice-help">არჩევის გზები ↘</a></nav>}
        </header>);
  const mediaPanel = (<div className={styles.media + (isLab ? " " + lab.media : "")}>
          <Gallery key={p.id} images={images} alt={p.name} emptyLabel={t("product.no_photo")} />
        </div>);
  const purchase = (<section className={styles.purchase + (isLab ? " " + lab.purchase : "")} aria-label={productCopy.price}>
          {isLab && <p className={lab.index}>PRICE / AVAILABILITY</p>}
          <p className={styles.priceLabel}>{productCopy.price}</p>
          <Price price={p.price} size="lg" />
          <p className={styles.availability} data-status={p.availability.status}>
            <span aria-hidden="true" />{t(`product.availability.${p.availability.status}` as MessageKey)}
          </p>
          {preview ? <div className={styles.previewAction}>
            <button className={ui.primaryAction} type="button" disabled>{productCopy.previewAction}</button>
            <p>{productCopy.previewHint}</p>
          </div> : <AddToCart key={p.id} disabled={purchaseBlocked}
            disabledDescriptionId={purchaseBlocked ? `purchase-reason-${p.id}` : undefined}
            maxQuantity={Math.min(store.maxQuantityPerLine, p.availability.available_to_sell ?? store.maxQuantityPerLine)} item={{
              productId: p.id, slug: p.slug, name: p.name, price: p.price.promo ?? p.price.base,
              image: images[0]?.src ?? null,
            }} />}
          {!preview && <ProductChoiceActions productId={p.id} productName={p.name} />}
          {purchaseBlocked && <div className={styles.purchaseRecovery}>
            <p id={`purchase-reason-${p.id}`}>{unavailable ? productCopy.soldOut : stockPending ? productCopy.confirmStock : productCopy.askPrice}</p>
            <div className={ui.actions}>
              <Link href={preview ? "/info/contact" : "/request?product=" + encodeURIComponent(p.id)} className={ui.secondaryAction}>{preview ? productCopy.contact : stockPending ? productCopy.stockContact : "სრული პირობების დაზუსტება"}</Link>
              {(unavailable || stockPending) && <Link href={typeHref} className={ui.quietAction}>{productCopy.browseType}</Link>}
            </div>
          </div>}

          {!preview && !purchaseBlocked && <Link href={"/request?product=" + encodeURIComponent(p.id)} className={ui.secondaryAction}>სრული პირობების დაზუსტება</Link>}
          {(store.deliveryMethods.length > 0) && <div className={styles.fulfillment}>
            <h2>{productCopy.deliveryTitle}</h2>
            <ul>
              {store.deliveryMethods.includes("delivery") && <li>{store.deliveryFee === null
                ? productCopy.deliveryUnknown
                : store.deliveryFee === 0 ? productCopy.deliveryFree
                : `${productCopy.deliveryFixed}: ${formatPrice(store.deliveryFee / 100)}.`}</li>}
              {store.deliveryMethods.includes("pickup") && <li>{productCopy.pickup}
                {store.contact.pickupAddress && <span className={styles.pickupAddress}>{store.contact.pickupAddress}</span>}
              </li>}
            </ul>
            <Link href="/info/delivery" className={ui.quietAction}>{productCopy.deliveryDetails}</Link>
          </div>}
        </section>);
  const summary = (highlights.length > 0 || p.features.length > 0 || compatibility.show || store.showReview) && <div className={styles.summary + (isLab ? " " + lab.summary : "")}>
          {(highlights.length > 0 || p.features.length > 0) && <section>
            {isLab && <p className={lab.index}>KEY FACTS / SPECIFICATIONS</p>}
            <h2 className={styles.summaryTitle}>{productCopy.keyFacts}</h2>
            {highlights.length > 0 && <dl className={styles.highlights}>
              {highlights.map((spec) => <div key={spec.key}><dt>{spec.label}</dt><dd>{formatSpec(spec)}</dd></div>)}
            </dl>}
            {p.features.length > 0 && <ul className={styles.features}>
              {p.features.map((feature, index) => <li key={`${index}-${feature}`}><span aria-hidden="true">✓</span><span>{feature}</span></li>)}
            </ul>}
          </section>}
          <Compatibility data={compatibility} productId={p.id} />
          {store.showReview && <ReviewPanel product={p} catalog={catalog} />}
        </div>;
  const details = (<div id={isLab && !preview ? "product-specifications" : undefined} className={styles.details + (isLab ? " " + lab.details : "")} data-description={Boolean(p.description.trim())}>
        <section>
          <h2 className={ui.sectionTitle}>{t("product.specs")}</h2>
          <SpecTable product={p} catalog={catalog} />
        </section>
        {p.description.trim() && <section>
          <h2 className={ui.sectionTitle}>{t("product.description")}</h2>
          {preview ? <Description text={p.description} /> :
            <DescriptionVisibility key={p.id}><Description text={p.description} /></DescriptionVisibility>}
        </section>}
      </div>);
  const guidance = !preview && <section id={isLab ? "product-choice-help" : undefined} className={ui.panel + (isLab ? " " + lab.guidance : "")} data-testid="product-decision-help">
        {isLab && <p className={lab.index}>YOUR WORK / YOUR DECISION</p>}
        <h2 className={ui.sectionTitle}>{isLab ? "შენი სამუშაოსთვის" : "გამოგადგება შენი სამუშაოსთვის?"}</h2>
        <p className={ui.lead}>{isLab ? "სამუშაოს პირობები, ტექნიკის შესაძლებლობები და თავსებადობა — ინფორმაცია შენი არჩევანისთვის." : "შეამოწმე სამუშაოს პირობები, აუცილებელი მახასიათებლები და თავსებადობა. მხოლოდ ფასი ან ერთი ტექნიკური პარამეტრი საკმარისი არ არის."}</p>
        <div className={ui.actions}>
          {tasks.map(task => <Link key={task.id} href={"/choose/" + task.id} className={ui.secondaryAction}>{task.title} — რა გავითვალისწინო?</Link>)}
          <Link href="/help" className={tasks.length ? ui.quietAction : ui.secondaryAction}>დახმარება არჩევაში</Link>
        </div>
      </section>;

  return (
    <article className={styles.product + (isLab ? " " + lab.product + (preview ? " " + theme.theme : "") : "")}
      data-product-presentation={presentation} data-search-product={preview ? undefined : p.id} data-storefront-theme={preview && !isLab ? "" : undefined}>
      {!preview && <JsonLd data={productLd(p, { brand, images: images.map((i) => i.src), storeName: store.name })} />}
      {!preview && <JsonLd data={breadcrumbLd(crumbs)} />}
      {!preview && <Breadcrumbs items={crumbs} />}
      {!preview && <DecisionSignals key={p.id} events={["product_view", ...(stockPending ? ["product_stock_unknown" as const] : []),
        ...(noPrice ? ["product_price_unknown" as const] : []), ...(unavailable ? ["product_out_of_stock" as const] : [])]} />}
      {isLab ? <LabProductOverview heading={heading} media={mediaPanel} purchase={purchase} summary={summary}/>
        : <div className={styles.overview}>{heading}{mediaPanel}{purchase}{summary}</div>}
      {isLab ? <>{guidance}{details}</> : <>{details}{guidance}</>}

      {!preview && <DecisionFeedback key={p.id} area="product" />}
      {p.videos.length > 0 && <section className={styles.related}>
        <h2 className={ui.sectionTitle}>{t("product.videos")}</h2>
        <ul className={styles.videos}>{p.videos.map((video, index) => <li key={video}>
          <a href={video} className={ui.secondaryAction} target="_blank" rel="noopener noreferrer">
            {productCopy.videoView}{p.videos.length > 1 ? ` ${index + 1}` : ""}
            <span className="sr-only"> — {productCopy.newWindow}</span>
          </a>
        </li>)}</ul>
      </section>}

      {related.map((group) => <section key={group.type} id={`related-${group.type}`} className={styles.related}>
        <h2 className={ui.sectionTitle}>{group.type === "fits" ? "კატალოგში მითითებული მოდელები" : t(`rel.${group.type}` as MessageKey)}</h2>
        <RelatedProductContext product={p} type={group.type} products={group.products} />
        <ProductGrid products={group.products} />
      </section>)}
    </article>
  );
}
