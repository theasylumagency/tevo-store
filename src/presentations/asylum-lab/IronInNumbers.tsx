import Link from "next/link";
import { Price } from "@/components/Price";
import { t } from "@/i18n";
import { ironValue, type IronCardModel, type IronType } from "@/lib/homepage/iron";
import theme from "./theme.module.css";
import css from "./iron.module.css";

/** Type illustrations based on the four sketches. No SVG geometry encodes a measurement. */
function Schematic({ type }: { type: IronType }) {
  return <svg viewBox="0 0 320 200" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={css.diagram}>
    <g stroke="var(--ink-2)" strokeWidth="1" strokeDasharray="5 5" opacity=".5">
      <path d="M10 177H310 M160 10V190"/>
    </g>
    {type === "MOTOBLOCK" && <>
      <g stroke="var(--ink)" strokeWidth="2">
        <path d="M146 45 112 14M174 45 208 14M100 14H122M198 14H220"/>
        <rect x="134" y="32" width="52" height="12" rx="3"/>
        <rect x="122" y="44" width="76" height="34" rx="4"/>
        <path d="M148 78V128M172 78V128M34 128H286"/>
      </g>
      <g stroke="var(--lab-orange)" strokeWidth="2">
        {[52,92,132,188,228,268].map(x => <g key={x}><circle cx={x} cy="128" r="16" strokeDasharray="2 4"/><path d={`M${x-14} 128h28M${x} 114v28M${x-10} 118l20 20M${x+10} 118l-20 20`}/></g>)}
        <path d="M34 149H286" strokeDasharray="3 5" opacity=".6"/>
      </g>
    </>}
    {type === "FEED_MILL" && <>
      <g stroke="var(--ink)" strokeWidth="2">
        <rect x="134" y="70" width="72" height="40" rx="2"/>
        <circle cx="214" cy="90" r="5"/><path d="M218 87L232 76M142 110 104 172M198 110 236 172M120 150H222"/>
        <rect x="118" y="118" width="64" height="30" rx="7"/>
        <path d="M130 118v30M140 118v30M206 103 290 149M282 145l18 10"/>
        <circle cx="80" cy="161" r="16"/><circle cx="80" cy="161" r="4"/><path d="M80 161 112 151"/>
      </g>
      <g stroke="var(--lab-orange)" strokeWidth="2.5">
        <path d="M108 20H232L204 70H136Z"/>
        <path d="M150 36l-6 14M170 32v18M190 36l6 14" strokeDasharray="2 4"/>
      </g>
    </>}
    {type === "SPRAYER" && <>
      <g stroke="var(--ink)" strokeWidth="2">
        <rect x="98" y="53" width="115" height="83" rx="17"/>
        <rect x="140" y="43" width="31" height="10" rx="2"/>
        <path d="M98 112H80V153H220V136M80 153H58M220 153H247"/>
        <path d="M213 110C265 113 279 85 262 55L282 30"/>
        <circle cx="256" cy="96" r="19"/><circle cx="256" cy="96" r="6"/>
      </g>
      <g stroke="var(--lab-orange)" strokeWidth="2">
        <rect x="111" y="106" width="42" height="27" rx="3"/>
        <path d="M286 25l10 7M288 22 304 17M294 28l15 1M295 36l12 8"/>
        <path d="M111 90H200" strokeDasharray="4 5"/>
      </g>
    </>}
    {type === "ATV" && <>
      <g stroke="var(--ink)" strokeWidth="2">
        <circle cx="80" cy="151" r="27"/><circle cx="80" cy="151" r="12"/>
        <circle cx="244" cy="151" r="27"/><circle cx="244" cy="151" r="12"/>
        <path d="M42 126Q80 88 118 126M208 126Q244 88 280 126M34 95H116M44 95l6 18M108 95l-4 16M112 89Q114 79 126 79H178Q186 79 186 87L214 81M212 81 204 51M190 49H222M222 97H290M232 97l4 16M282 97l-4 16M108 132H212"/>
      </g>
      <g stroke="var(--lab-orange)" strokeWidth="2.5">
        <rect x="124" y="97" width="46" height="34" rx="4"/><path d="M134 97v34M142 97v34"/>
      </g>
    </>}
    <g stroke="var(--lab-mutation)" strokeWidth="1.5">
      <path d="M18 187v-5M18 187H302M302 182v5" opacity=".85"/>
      <path d="M18 187v6M302 187v6"/>
    </g>
  </svg>;
}

function IronCard({ card, index }: { card: IronCardModel; index: number }) {
  const { product: p, type, typeLabel, facts, callouts, notes } = card;
  return <article className={css.card} data-iron-product={p.id}>
    <figure className={css.figure}>
      <div className={css.figureHead}>
        <span className={css.mono}>FIG. {String(index + 4).padStart(3, "0")} / {type.replaceAll("_", " ")}</span>
        <span className={css.stock} data-status={p.availability.status}>{t(`product.availability.${p.availability.status}`)}</span>
      </div>
      <Schematic type={type}/>
      <div className={css.callouts} aria-hidden="true">{callouts.map(spec => <div key={spec.key}>
        <span>{spec.label}</span><strong>{ironValue(spec)}</strong>
      </div>)}</div>
      <figcaption className={css.figcaption}>ტიპის სქემა · არა კონკრეტული მოდელის ნახაზი</figcaption>
    </figure>
    <div className={css.body}>
      <div className={css.identity}>
        <h3>{p.name}</h3><p>{typeLabel}{p.subtitle ? " · " + p.subtitle : ""}</p>
      </div>
      <div className={css.price}><Price price={p.price} size="lg"/></div>
      <dl className={css.specs}>
        {facts.map(spec => <div key={spec.key} data-iron-spec={spec.key}><dt>{spec.label}</dt><dd>{ironValue(spec)}</dd></div>)}
      </dl>
      {notes.length > 0 && <p className={css.notes}>{notes.map(spec => spec.label + ": " + ironValue(spec)).join(" · ")}</p>}
      <Link href={`/p/${p.slug}`} className={css.cta}><span>მონაცემები და ფოტოები</span><span aria-hidden="true">↗</span></Link>
    </div>
  </article>;
}

export function IronInNumbers({ cards }: { cards: IronCardModel[] }) {
  if (!cards.length) return null;
  const last = String(cards.length + 3).padStart(3, "0");
  return <section className={`${theme.dark} ${css.section}`} aria-labelledby="iron-title" data-testid="iron-in-numbers">
    <header className={css.header}>
      <div className={css.copy}>
        <p className={css.mono}>FIG. {cards.length === 1 ? "004" : "004–" + last} / SPEC SHEET</p>
        <h2 id="iron-title">რკინა <span>ციფრებში.</span></h2>
        <p>ზომა, ძალა და ფასი. კონკრეტული ტექნიკის მონაცემები კატალოგიდან — თავად მანქანა პროდუქტის გვერდზე.</p>
      </div>
      <div className={css.headerAside}>
        <span className={css.stamp} aria-hidden="true">NO GLOSS.<br/>ONLY IRON.</span>
        <Link href="/search" className={css.catalogLink}>სრული კატალოგი ↗</Link>
      </div>
    </header>
    <div className={css.grid} data-count={cards.length}>
      {cards.map((card, index) => <IronCard key={card.product.id} card={card} index={index}/>)}
    </div>
    <footer className={css.legend}>
      <div className={css.legendItems}><span><i className={css.orange}/>სქემის აქცენტი</span><span><i className={css.lime}/>კატალოგის მონაცემი</span><span><i className={css.dashed}/>საორიენტაციო ხაზი</span></div>
      <p>წყარო: მაღაზიის მოქმედი კატალოგი. სქემები პირობითია, ზომები არ არის მასშტაბში.</p>
    </footer>
  </section>;
}
