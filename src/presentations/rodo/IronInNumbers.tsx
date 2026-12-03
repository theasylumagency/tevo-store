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
        <circle cx="18" cy="142" r="4"/>
        <path d="M22 142H96" strokeWidth="3"/>
        <path d="M40 142V172M33 172H47"/>
        <rect x="96" y="130" width="170" height="10"/>
        <rect x="128" y="74" width="92" height="56" rx="14"/>
        <rect x="161" y="66" width="26" height="8" rx="2"/>
        <path d="M232 130V96M252 130V96"/>
        <circle cx="188" cy="159" r="18"/><circle cx="188" cy="159" r="6"/>
      </g>
      <g stroke="var(--lab-orange)" strokeWidth="2">
        <rect x="100" y="100" width="24" height="30" rx="3"/><circle cx="112" cy="92" r="5"/>
        <circle cx="242" cy="92" r="22"/><circle cx="242" cy="92" r="8"/>
        <path d="M264 92Q292 96 290 128M286 128L296 138"/>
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
    <g stroke="var(--ink-2)" strokeWidth="1" opacity=".65">
      <path d="M18 187H302M18 182v10M302 182v10" strokeDasharray="3 4"/>
    </g>
  </svg>;
}

/** A single pair of catalog facts shares the canvas with the drawing. */
function IronCard({ card, index }: { card: IronCardModel; index: number }) {
  const { product: p, type, callouts } = card;
  return <article className={css.card} data-iron-product={p.id}>
    <figure className={css.figure}>
      <figcaption className={css.figureHead}>
        <span className={css.mono}>FIG. {String(index + 3).padStart(3, "0")}</span>
        <span className={css.figcaption}>ტიპის სქემა · არა მასშტაბში</span>
      </figcaption>
      <div className={css.drawing} data-iron-drawing="">
        <Schematic type={type}/>
        <dl className={css.callouts}>
          {callouts.map(spec => <div key={spec.key} data-iron-spec={spec.key}>
            <dt>{spec.label}</dt><dd>{ironValue(spec)}</dd>
          </div>)}
        </dl>
      </div>
    </figure>
    <div className={css.body}>
      <h3>{p.name}</h3>
      <div className={css.commerce}>
        <div className={css.price}><Price price={p.price}/></div>
        <p className={css.stock} data-status={p.availability.status}>{t(`product.availability.${p.availability.status}`)}</p>
      </div>
      <Link href={`/p/${p.slug}`} className={css.cta}><span>პროდუქტის ნახვა</span><span aria-hidden="true">↗</span></Link>
    </div>
  </article>;
}

export function IronInNumbers({ cards }: { cards: IronCardModel[] }) {
  if (!cards.length) return null;
  return <section className={`${theme.dark} ${css.section}`} aria-labelledby="iron-title" data-testid="iron-in-numbers">
    <header className={css.header}>
      <div className={css.copy}>
        <p className={css.mono}>SPEC SHEET</p>
        <h2 id="iron-title">რკინა <span>ციფრებში.</span></h2>
      </div>
      <div className={css.headerAside}>
        <span className={css.stamp} aria-hidden="true">NO GLOSS.<br/>ONLY IRON.</span>
        <Link href="/search" className={css.catalogLink}>სრული კატალოგი ↗</Link>
      </div>
    </header>
    <div className={css.grid} data-iron-grid="" data-count={cards.length} tabIndex={0} role="group" aria-label="ტექნიკის სქემები">
      {cards.map((card, index) => <IronCard key={card.product.id} card={card} index={index}/>)}
    </div>
    {cards.length > 1 && <p className={css.scrollHint}>გადაფურცლე სხვა ტექნიკის სანახავად →</p>}
    <p className={css.legend}>მონაცემები მოქმედი კატალოგიდან. სქემები ტექნიკის ტიპს ასახავს და არა კონკრეტული მოდელის ზუსტ ნახაზს.</p>
  </section>;
}
