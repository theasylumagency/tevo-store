import Image from "next/image";
import Link from "next/link";
import { HomeSections } from "@/components/homepage/HomeBlocks";
import type { HomePresentationModel } from "@/components/homepage/prepare";
import { Price } from "@/components/Price";
import { ProductImage } from "@/components/ProductImage";
import { ProductChoiceActions } from "@/components/choices/ProductChoiceActions";
import { getIndex, toSlug } from "@/lib/catalog";
import { initialHome } from "@/lib/homepage/model";
import { mainImage } from "@/lib/catalog/product-media";
import { formatSpec, productHighlights } from "@/lib/catalog/product-presentation";
import type { Product } from "@/lib/catalog/types";
import { t } from "@/i18n";
import { Arrow } from "./Brand";
import { FieldCatalog } from "./FieldCatalog";
import { catalogPage, tireSizes } from "./catalog";
import { PartsLink } from "./PartsLink";
import css from "./store.module.css";

function CatalogProduct({ product, available }: { product: Product; available: Set<string> }) {
  const photo = mainImage(product);
  const details = productHighlights(product);
  return <article className={css.feature} data-agrotrade-product={product.id}>
    <Link href={"/p/" + product.slug} prefetch={false}>
      <ProductImage item={photo} available={!!photo && available.has(photo.file)} alt={product.name}
        sizes="(max-width: 680px) 45vw, (max-width: 1450px) 23vw, 350px" className={css.productPhoto}/>
      <h3>{product.name}</h3>
      {details.length > 0 && <dl>{details.map(s => <div key={s.key}><dt>{s.label}</dt><dd>{formatSpec(s)}</dd></div>)}</dl>}
      <Price price={product.price}/><span className={css.availability}>{t(`product.availability.${product.availability.status}`)}</span>
    </Link>
    <ProductChoiceActions productId={product.id} productName={product.name} compact/>
  </article>;
}

function Introduction({ model }: { model: HomePresentationModel }) {
  const { doc, available, introPhoto, previewScreen, hasIntroAction, introTarget } = model;
  const defaults = initialHome().intro;
  const title = doc.intro.title.trim() && doc.intro.title !== defaults.title ? doc.intro.title : "";
  const text = doc.intro.text.trim() && doc.intro.text !== defaults.text ? doc.intro.text : "";
  const photo = previewScreen === "mobile" && available.has(doc.intro.mobilePhoto) ? doc.intro.mobilePhoto : introPhoto;
  const heading = title || "სასოფლო-სამეურნეო ტექნიკა და ნაწილები";
  if (!title && !text && !photo && !hasIntroAction) return <h1 className="sr-only">{heading}</h1>;
  return <section className={css.intro}>
    <div>
      <h1>{heading}</h1>{text && <p>{text}</p>}
      {hasIntroAction && introTarget && <Link className={css.primary} href={introTarget}>{doc.intro.target.label}<Arrow/></Link>}
    </div>
    {photo && <picture>
      {!previewScreen && available.has(doc.intro.mobilePhoto) && <source media="(max-width: 650px)" srcSet={"/media/" + doc.intro.mobilePhoto}/>}
      <Image src={"/media/" + photo} alt="" fill sizes="(max-width: 650px) 100vw, 50vw" preload unoptimized
        style={{ objectPosition: doc.intro.focalX + "% " + doc.intro.focalY + "%" }}/>
    </picture>}
  </section>;
}

function Parts({ sizes, href }: { sizes: string[]; href?: string }) {
  return <section className={css.parts} aria-label="ნაწილების შერჩევა">
    {href && sizes.length > 0 && <div className={css.tires}>
      <div className={css.detail}>
        <Image src="/agrotrade/workshop-wheel.webp" alt="მოტობლოკის საბურავის გვერდი" fill unoptimized/>
        <svg className={css.leader} aria-hidden="true" viewBox="0 0 1250 833" preserveAspectRatio="xMidYMid slice">
          <path d="M808 236H650l-114 114H0" fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
          <circle cx="808" cy="236" r="39" fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
          <circle cx="808" cy="236" r="15" fill="currentColor"/>
        </svg>
      </div>
      <div className={css.sizePicker}>
        <h2>რა ზომა აწერია საბურავს?</h2>
        <p>ზომა საბურავის გვერდზე მოძებნე.</p>
        <div className={css.sizes}>
          {sizes.map(size => <Link key={size} prefetch={false} href={href + "?" + new URLSearchParams({ tire_size: size })}
            aria-label={"საბურავები " + size}>{size}</Link>)}
        </div>
      </div>
    </div>}
    <div className={css.fit}>
      <h2>რა ტექნიკა გაქვს?</h2>
      <p>აირჩიე ბრენდი და მოდელი, რომ შესაბამისი ნაწილები ნახო.</p>
      <PartsLink/>
    </div>
  </section>;
}

export async function AgrotradeHome({ model }: { model: HomePresentationModel }) {
  const { doc, categories, picks, available, sections, primaryOffer } = model;
  const { visible, types } = await getIndex();
  const tire = types.get("TIRE");
  const hasCatalog = sections.some(s => s.key === "catalog");
  const selected = picks.filter(p => !primaryOffer || p.id !== model.offer?.id);
  const first = selected[0];
  const picksHref = doc.picks.mode === "type" && first ? "/catalog/" + toSlug(first.category) + "/" + toSlug(first.product_type) : undefined;
  const other = sections.filter(s => s.key !== "picks" && s.key !== "catalog" && !(primaryOffer && s.key === "offer"));
  return <div className={css.home} data-home-presentation="agrotrade" data-home-renderer="agrotrade">
    <Introduction model={model}/>
    {primaryOffer && <HomeSections model={{...model, sections: sections.filter(s => s.key === "offer")}}
      afterPrimaryOffer={null} offerIsPageHeading={false}/>}
    {hasCatalog && (categories.length ? <FieldCatalog key={categories.map(c => c.id).join(",")}
      pages={categories.map(category => catalogPage(category, visible))} title={doc.catalogTitle.trim() || "კატეგორიები"}/> :
      <p>კატალოგი მზადდება. პროდუქტის შესახებ შეგიძლია <Link href="/info/contact">დაგვიკავშირდე</Link>.</p>)}
    <Parts sizes={tireSizes(visible)} href={tire?.facets.includes("tire_size") ? "/catalog/" + toSlug(tire.category) + "/tire" : undefined}/>
    {sections.some(s => s.key === "picks") && selected.length > 0 && <section className={css.shelf}>
      <div className={css.sectionHead}>
        <h2>{doc.picks.title.trim() || "შერჩეული ტექნიკა"}</h2>
        {picksHref && <Link href={picksHref}>ყველას ნახვა <Arrow diagonal/></Link>}
      </div>
      {doc.picks.text.trim() && <p>{doc.picks.text}</p>}
      <div className={css.shelfGrid}>{selected.slice(0, 4).map(p => <CatalogProduct key={p.id} product={p} available={available}/>)}</div>
    </section>}
    <HomeSections model={{...model, sections: other}} afterPrimaryOffer={null} offerIsPageHeading={false}/>
    <nav className={css.readMore} aria-label="შერჩევა და მომსახურება">
      <Link href="/help">ტექნიკის შერჩევა <Arrow diagonal/></Link>
      <Link href="/info/warranty">გარანტია და სერვისი <Arrow diagonal/></Link>
      <Link href="/info/delivery">მიწოდების პირობები <Arrow diagonal/></Link>
    </nav>
  </div>;
}
