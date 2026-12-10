import Image from "next/image";
import Link from "next/link";
import { HomeSections } from "@/components/homepage/HomeBlocks";
import type { HomePresentationModel } from "@/components/homepage/prepare";
import { Price } from "@/components/Price";
import { ProductImage } from "@/components/ProductImage";
import { initialHome } from "@/lib/homepage/model";
import { mainImage } from "@/lib/catalog/product-media";
import { formatSpec, productHighlights } from "@/lib/catalog/product-presentation";
import type { Product } from "@/lib/catalog/types";
import { t } from "@/i18n";
import { PartsLink } from "./PartsLink";
import css from "./store.module.css";

function CatalogProduct({ product, available }: { product: Product; available: Set<string> }) {
  const photo = mainImage(product);
  const details = productHighlights(product);
  return <Link href={"/p/" + product.slug} className={css.feature} data-agrotrade-product={product.id}>
    <ProductImage item={photo} available={!!photo && available.has(photo.file)} alt={product.name}
      sizes="(max-width: 650px) 40vw, (max-width: 1000px) 28vw, 290px" className={css.productPhoto} priority/>
    <div className={css.featureCopy}>
      <h2>{product.name}</h2>
      {details.length > 0 && <dl>{details.map(s => <div key={s.key}><dt>{s.label}</dt><dd>{formatSpec(s)}</dd></div>)}</dl>}
      <Price price={product.price}/><span className={css.availability}>{t(`product.availability.${product.availability.status}`)}</span>
    </div>
  </Link>;
}

export function AgrotradeHome({ model }: { model: HomePresentationModel }) {
  const { doc, categories, introPhoto, picks, available, sections } = model;
  const defaults = initialHome();
  const leadProduct = model.primaryOffer ? model.offer : sections.some(s => s.key === "picks") ? picks[0] : undefined;
  const title = doc.intro.title.trim() && doc.intro.title !== defaults.intro.title ? doc.intro.title : "ტექნიკა და ნაწილები";
  const text = doc.intro.text.trim() && doc.intro.text !== defaults.intro.text ? doc.intro.text :
    "მოტობლოკები, ფერმის აღჭურვილობა და სათადარიგო ნაწილები. შეადარე მოდელები და ნახე მათი მახასიათებლები.";
  const photo = model.previewScreen === "mobile" && available.has(doc.intro.mobilePhoto) ? doc.intro.mobilePhoto : introPhoto;
  const hasCatalog = sections.some(s => s.key === "catalog");
  const morePicks = picks.filter(p => p.id !== leadProduct?.id).slice(0, 4);
  return <div className={css.home} data-home-presentation="agrotrade" data-home-renderer="agrotrade">
    <div className={css.opening} data-feature={!!leadProduct}>
      <div className={css.intro}>
        <h1>{title}</h1><p>{text}</p>
        <Link className={css.primary} href={model.hasIntroAction && model.introTarget ? model.introTarget : "/search"}>
          {model.hasIntroAction ? doc.intro.target.label : "კატალოგის ნახვა"}
        </Link>
      </div>
      <div className={css.plate}>
        {photo ? <picture>
          {!model.previewScreen && available.has(doc.intro.mobilePhoto) && <source media="(max-width: 650px)" srcSet={"/media/" + doc.intro.mobilePhoto}/>}
          <Image src={"/media/" + photo} alt="" fill sizes="(max-width: 650px) 100vw, 46vw" preload unoptimized
            style={{objectPosition: doc.intro.focalX + "% " + doc.intro.focalY + "%"}}/>
        </picture> : <Image src="/agrotrade/workshop-wheel.webp" alt="მოტობლოკის საბურავის პროტექტორი სახელოსნოში" fill preload unoptimized/>}
      </div>
      {leadProduct && <aside className={css.specimen} aria-label="პროდუქტი კატალოგიდან"><CatalogProduct product={leadProduct} available={available}/></aside>}
    </div>

    {hasCatalog && <section className={css.directory} id="catalog" aria-labelledby="agrotrade-categories">
      <div className={css.sectionHead}><h2 id="agrotrade-categories">{doc.catalogTitle.trim() || "კატეგორიები"}</h2>
        <Link href="/search">სრული კატალოგი</Link></div>
      {categories.length ? <div className={css.categoryList}>{categories.map(c => <Link key={c.id} href={"/catalog/" + c.slug}>
        <span>{c.name}</span><small>{c.count} პროდუქტი</small></Link>)}</div> : <p>კატალოგი მზადდება. პროდუქტის შესახებ შეგიძლია <Link href="/info/contact">დაგვიკავშირდე</Link>.</p>}
    </section>}

    {sections.some(s => s.key === "picks") && morePicks.length > 0 && <section className={css.shelf}>
      <div className={css.sectionHead}><h2>{doc.picks.title.trim() || "შერჩეული ტექნიკა"}</h2></div>
      <div className={css.shelfGrid}>{morePicks.map(p => <CatalogProduct key={p.id} product={p} available={available}/>)}</div>
    </section>}
    <section className={css.parts}><div><h2>რომელი ნაწილი ერგება შენს ტექნიკას?</h2>
      <p>მოძებნე შენი მოდელი და ნახე მასთან დაკავშირებული ნაწილები, საბურავები და დანადგარები.</p>
    </div><PartsLink/></section>
    <HomeSections model={{...model, sections: sections.filter(s => s.key !== "picks" && s.key !== "catalog" && !(s.key === "offer" && model.primaryOffer))}}
      afterPrimaryOffer={null} offerIsPageHeading={false}/>
    <nav className={css.readMore} aria-label="შერჩევა და მომსახურება">
      <Link href="/help">ტექნიკის შერჩევა</Link><Link href="/info/warranty">გარანტია და სერვისი</Link><Link href="/info/delivery">მიწოდების პირობები</Link>
    </nav>
  </div>;
}
