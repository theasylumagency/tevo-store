import Link from "next/link";
import { initialHome } from "@/lib/homepage/model";
import type { HomePresentationModel } from "@/components/homepage/prepare";
import type { CatalogSearchIndex } from "@/lib/catalog/search";
import { HomeImage, HomeDailyPick, HomeSections } from "@/components/homepage/HomeBlocks";
import { DecisionEntry } from "@/components/decisions/DecisionEntry";
import { SearchBox } from "@/components/SearchBox";
import type { IronCardModel } from "@/lib/homepage/iron";
import { ValikoSection } from "@/components/homepage/ValikoSection";
import { IronInNumbers } from "./IronInNumbers";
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

/** Dialogue first; work tools and exploration remain optional. */
export function RodoHome({ model, searchIndex, ironCards }: { model: HomePresentationModel; searchIndex: CatalogSearchIndex; ironCards: IronCardModel[] }) {
  const { doc, available, introPhoto, previewScreen, entryBrands, entryTasks, contact, hasIntroAction, introTarget } = model;
  const defaults = initialHome().intro;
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
  const closing = remaining.filter(({ key }) => key === "catalog" || key === "service");
  const editorial = remaining.filter(section => !collections.includes(section) && !closing.includes(section));
  const orderedClosing = [...closing.filter(({ key }) => key === "service"), ...closing.filter(({ key }) => key === "catalog")];

  return <div className={`${shared.home} ${theme.field} ${css.lab}`} data-home-preset={doc.preset} data-home-presentation="rodo" data-home-renderer="rodo">
    <div className={`${shared.stack} ${css.stack}`}>
      <div className={`${css.opening} ${theme.theme} ${theme.dark}`}>
        <div className={css.stripeFrame}><div className={css.stripes} aria-hidden="true"/></div>
        <header className={css.hero} data-testid="lab-hero">
          <div className={css.heroCopy}>
            <p className={css.kicker}>FIG. 001 / HUMAN AUTHORITY</p>
            <h1 className={css.headline}><span>შენი საქმე.</span>{" "}<span>მეტი შესაძლებლობა.</span></h1>
            <p className={css.lead}>სასოფლო-სამეურნეო ტექნიკა, ხელსაწყოები და ნაწილები. მოძებნე მოდელი ან მოგვიყევი, რისი გაკეთება გინდა.</p>
            <div id="lab-search" className={css.searchFrame} data-testid="lab-dialogue" inert={!!previewScreen}>
              <SearchBox index={searchIndex} appearance="rodo-home"/>
            </div>
            <p className={css.example}>მაგალითად: „მოტობლოკი მჭირდება, მგონი ჰიროკო ჰქვია.“</p>
          </div>
          <LeverDiagram/>
        </header>
        <div className={css.signal}>
          <nav className={css.trustLinks} aria-label="შეძენის პირობები">
            <Link href="/info/warranty">გარანტია და სერვისი</Link>
            <Link href="/info/delivery">მიწოდება და თვითგატანა</Link>
            <Link href="/choose/parts">ნაწილები და თავსებადობა</Link>
          </nav>
          <Link href="/search" className={css.catalogLink}>სრული კატალოგი <ChevronIcon size={20}/></Link>
        </div>
      </div>
      {priority.length > 0 && <HomeSections model={{ ...model, sections: priority }} offerIsPageHeading={false} afterPrimaryOffer={null}/>}
      <div className={css.paths}>
        <DecisionEntry appearance="rodo" brands={entryBrands} tasks={entryTasks} contact={contact}/>
      </div>
      <IronInNumbers cards={ironCards}/>
      <HomeSections model={{ ...model, sections: collections }} offerIsPageHeading={false} afterPrimaryOffer={null}/>
      <ValikoSection content={doc.valiko} previewScreen={previewScreen} className={theme.iron}/>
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
      <HomeSections model={{ ...model, sections: orderedClosing }} offerIsPageHeading={false} afterPrimaryOffer={null}/>
    </div>
  </div>;
}
