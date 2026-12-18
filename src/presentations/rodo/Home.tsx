import Link from "next/link";
import { getImageProps } from "next/image";
import { initialHome, rodoFilmTitleDefaults, valikoFilms, type ValikoFilm } from "@/lib/homepage/model";
import type { HomePresentationModel } from "@/components/homepage/prepare";
import type { CatalogSearchIndex } from "@/lib/catalog/search";
import { HomeImage, HomeDailyPick, HomeSections, HomeProductCards } from "@/components/homepage/HomeBlocks";
import { DecisionEntry } from "@/components/decisions/DecisionEntry";
import { SearchBox } from "@/components/SearchBox";
import type { IronCardModel } from "@/lib/homepage/iron";
import { ValikoSection } from "@/components/homepage/ValikoSection";
import { Valiko } from "./valiko/ValikoComparison";
import { IronInNumbers } from "./IronInNumbers";
import { HowToBuy } from "./HowToBuy";
import type { RodoGroupView } from "@/lib/homepage/rodo-groups";
import { ChevronIcon } from "@/components/StoreIcons";
import foundation from "@/components/storefront/foundation.module.css";
import shared from "@/components/homepage/home.module.css";
import theme from "./theme.module.css";
import css from "./home.module.css";

/** A diagram of a lever, not a claim about a product or its capabilities. */
function LeverDiagram() {
  return <div className={css.diagram} aria-hidden="true">
    <svg viewBox="0 0 320 300" className={css.blueprint}>
      <defs><pattern id="lever-grid" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M20 0H0V20" fill="none" stroke="#414443" strokeWidth=".6"/>
      </pattern></defs>
      <path d="M0 0H320V300H0Z" fill="url(#lever-grid)"/>
      <circle cx="160" cy="150" r="104" stroke="#5f635e" fill="none" strokeDasharray="3 8"/>
      <path d="M160 27V273M36 150H284" stroke="#5f635e" strokeWidth=".7" strokeDasharray="4 7"/>
      <path d="M160 159 126 216H194Z" fill="#1c1f1f" stroke="#dfded7" strokeWidth="2"/>
      <path d="M48 194 269 86" stroke="#ff7830" strokeWidth="12" strokeLinecap="square"/>
      <circle cx="160" cy="140" r="9" fill="#1c1f1f" stroke="#dfded7" strokeWidth="2"/>
      <path d="M69 113V171M57 157l12 14 12-14" stroke="#d1ff00" fill="none" strokeWidth="2"/>
      <path d="M251 139V80M239 94l12-14 12 14" stroke="#d1ff00" fill="none" strokeWidth="2"/>
      <path d="M110 229H210M110 224V234M210 224V234" stroke="#8b9088"/>
      <text x="15" y="24" fill="#bbbdb4" fontFamily="monospace" fontSize="10">FIG. 002 / LEVER</text>
      <text x="15" y="283" fill="#bbbdb4" fontFamily="monospace" fontSize="10">INPUT: HUMAN</text>
      <text x="306" y="283" textAnchor="end" fill="#d1ff00" fontFamily="monospace" fontSize="10">CONTROL: HUMAN</text>
    </svg>
    <div className={css.diagramTag}>MORE POWER.<br/>STILL YOUR HANDS.</div>
  </div>;
}

const campaignHero = "/rodo/v3/hero-image.webp";
const heroSizes = "(max-width: 650px) 94vw, (max-width: 1280px) 45vw, 560px";

function heroProps(src: string) {
  return getImageProps({
    src, alt: "", width: 1200, height: 900, sizes: heroSizes, loading: "eager",
    // Keep the original as the non-srcset fallback and preserve its canonical URL.
    overrideSrc: src,
  }).props;
}

// This hint can be emitted with the shell, before request-time prices are ready.
// An editor-selected crop is discovered by <picture> instead, never preload both.
export function CampaignHeroHint() {
  const { srcSet, sizes } = heroProps(campaignHero);
  return <link rel="preload" as="image" imageSrcSet={srcSet} imageSizes={sizes} fetchPriority="high"/>;
}

/** Approved campaign image, replaceable through the homepage editor. */
function HeroVisual({ model }: { model: HomePresentationModel }) {
  const { rodoHero } = model.doc;
  const local = (file: string) => file && model.available.has(file) ? "/media/" + file : "";
  const desktop = local(rodoHero.photo) || local(rodoHero.mobilePhoto) || campaignHero;
  const mobile = local(rodoHero.mobilePhoto) || desktop;
  const src = model.previewScreen === "mobile" ? mobile : desktop;
  const props = heroProps(src);
  const mobileProps = heroProps(mobile);
  return <div className={css.heroVisual} data-testid="rodo-hero-visual">
    <picture>
      {!model.previewScreen && mobile !== desktop && <source media="(max-width: 650px)" srcSet={mobileProps.srcSet || mobile} sizes={heroSizes}/>}
      {/* getImageProps allows browser-native art direction without fetching both crops. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...props} alt="" fetchPriority="high" className={css.heroPhoto} style={{ objectPosition: `${rodoHero.focalX}% ${rodoHero.focalY}%` }}/>
    </picture>
    <LeverDiagram/>
    <span className={css.mobilePhotoTag} aria-hidden="true">MORE POWER. STILL YOUR HANDS.</span>
  </div>;
}

function RodoShelf({ group, model, block, index }: { group: RodoGroupView; model: HomePresentationModel; block: string; index: number }) {
  return <section className={shared.section} data-home-block={block} data-rodo-group={group.id} aria-labelledby={`rodo-group-${index}-title`}>
    <div className={shared.sectionHead}>
      <h2 id={`rodo-group-${index}-title`} className={foundation.sectionTitle}>{group.title}</h2>
      {group.href && <Link href={group.href} className={foundation.quietAction}>ყველას ნახვა <ChevronIcon size={18}/></Link>}
    </div>
    {group.text && <p className={shared.sectionCopy}>{group.text}</p>}
    {group.source === "sales" && <p className={shared.sectionCopy}>ბოლო 30 დღის დადასტურებული გაყიდვების მიხედვით.</p>}
    {group.products.length ? <HomeProductCards products={group.products} model={model}/> : <p className={foundation.lead}>პროდუქტები ჯერ არ ჩანს.</p>}
  </section>;
}

/** Dialogue first; work tools and exploration remain optional. */
export function RodoHome({ model, searchIndex, ironCards }: { model: HomePresentationModel; searchIndex: CatalogSearchIndex; ironCards: IronCardModel[] }) {
  const { doc, available, introPhoto, previewScreen, entryBrands, entryTasks, contact, hasIntroAction, introTarget } = model;
  const defaults = initialHome().intro;
  const filmTitles = Object.fromEntries(valikoFilms.map(id => [id, doc.rodoFilmTitles[id].trim() || rodoFilmTitleDefaults[id]])) as Record<ValikoFilm,string>;
  const covers = Object.fromEntries(valikoFilms.map(id => [id, available.has(doc.rodoFilmCovers[id]) ? "/media/" + doc.rodoFilmCovers[id] : "/rodo/v3/" + id + "-cover.webp"])) as Record<ValikoFilm,string>;
  const editorialTitle = doc.intro.title.trim();
  const editorialText = doc.intro.text.trim();
  const showEditorial = !!(introPhoto || hasIntroAction ||
    (editorialTitle && editorialTitle !== defaults.title) ||
    (editorialText && editorialText !== defaults.text));

  // A genuine scheduled offer retains its editorial priority. Otherwise the
  // approved RODO composition starts with work paths, not a category directory.
  const priority = model.primaryOffer ? model.sections.filter(section => section.key === "offer") : [];
  const remaining = model.sections.filter(section => !priority.includes(section));
  const collections = remaining.filter(({ key }) => key === "picks" || key === "seasonal" || key === "popular");
  const extraCollections = collections.filter(({ key }) => key !== "picks");
  const closing = remaining.filter(({ key }) => key === "catalog" || key === "service");
  const editorial = remaining.filter(section => !collections.includes(section) && !closing.includes(section));
  const closingService = closing.filter(({ key }) => key === "service");
  const closingCatalog = closing.filter(({ key }) => key === "catalog");

  return <div className={`${shared.home} ${theme.field} ${css.lab}`} data-home-preset={doc.preset} data-home-presentation="rodo" data-home-renderer="rodo">
    <div className={`${shared.stack} ${css.stack}`}>
      <div className={`${css.opening} ${theme.iron}`}>
        <div className={css.stripeFrame}><div className={css.stripes} aria-hidden="true"/></div>
        <header className={css.hero} data-testid="lab-hero">
          <div className={css.heroCopy}>
            <p className={css.kicker}>FIG. 001 / HUMAN AUTHORITY</p>
            <h1 className={css.headline}><span>შენი საქმე.</span>{" "}<span>მეტი შესაძლებლობა</span></h1>
            <p className={css.lead}>სასოფლო-სამეურნეო ტექნიკა, ხელსაწყოები და ნაწილები. მოძებნე მოდელი ან მოგვიყევი, რისი გაკეთება გინდა.</p>
            <div id="lab-search" className={css.searchFrame} data-testid="lab-dialogue" inert={!!previewScreen}>
              <SearchBox index={searchIndex} appearance="rodo-home"/>
            </div>
            <p className={css.example}>მაგალითად: „მოტობლოკი მჭირდება, მგონი ჰიროკო ჰქვია.“</p>
          </div>
          <HeroVisual model={model}/>
        </header>
        <div className={css.signal}>
          <nav className={css.trustLinks} aria-label="შეძენის პირობები">
            <Link href="/info/warranty">გარანტია და სერვისი</Link>
            <Link href="/info/delivery">მიწოდება და თვითგატანა</Link>
            <Link href="/choose/parts">ნაწილები და თავსებადობა</Link>
          </nav>
          <a href="#catalog" className={css.catalogLink}>სრული კატალოგი <ChevronIcon size={20}/></a>
        </div>
      </div>
      {priority.length > 0 && <HomeSections model={{ ...model, sections: priority }} offerIsPageHeading={false} afterPrimaryOffer={null}/>}
      {/* Real products and prices right under the hero, so the first scroll reads as a store. */}
      {model.rodoGroups[0] && <RodoShelf group={model.rodoGroups[0]} model={model} block="picks" index={0}/>}
      <div className={css.paths}>
        <DecisionEntry appearance="rodo" brands={entryBrands} tasks={entryTasks} contact={contact}/>
      </div>
      <IronInNumbers cards={ironCards}/>
      <HowToBuy contact={contact} delivery={model.purchase.delivery} pickupAddress={model.purchase.pickupAddress}/>
      <ValikoSection profileHref="/valiko" content={{ ...doc.valiko, filmTitles }} previewScreen={previewScreen} className={theme.iron} covers={covers}/>
      {showEditorial && <section className={css.editorial} aria-labelledby="lab-editorial-title">
        <div className={css.editorialCopy}>
          <h2 id="lab-editorial-title" data-testid="lab-editorial-title" className={foundation.sectionTitle}>{editorialTitle || defaults.title}</h2>
          {editorialText && <p className={foundation.lead}>{editorialText}</p>}
          {hasIntroAction && introTarget && <Link href={introTarget} className={foundation.secondaryAction}>{doc.intro.target.label}<ChevronIcon size={18}/></Link>}
        </div>
        {introPhoto && <HomeImage file={introPhoto} options={doc.intro} available={available} priority={false} previewScreen={previewScreen}/>}
      </section>}
      <HomeSections model={{ ...model, sections: editorial }} offerIsPageHeading={false} afterPrimaryOffer={null}/>
      <HomeDailyPick model={model}/>
      <HomeSections model={{ ...model, sections: closingService }} offerIsPageHeading={false} afterPrimaryOffer={null}/>
      {/* Close: a second shelf (placeholder for "ახლა ნახულობენ"), then the category directory. */}
      {model.rodoClosingGroups.map((group,index) => <RodoShelf key={group.id} group={group} model={model} block="rodo-group" index={index + 1}/>)}
      <HomeSections model={{ ...model, sections: extraCollections }} offerIsPageHeading={false} afterPrimaryOffer={null}/>
      <HomeSections model={{ ...model, sections: closingCatalog }} offerIsPageHeading={false} afterPrimaryOffer={null}/>
      {!previewScreen && <Valiko/>}
    </div>
  </div>;
}
