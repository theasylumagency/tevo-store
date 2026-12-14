import Link from "next/link";
import { comparisonHref } from "@/lib/choices/types";
import { formatPrice } from "@/lib/format";
import { variantLabels } from "@/lib/catalog/variant-labels";
import type { Product } from "@/lib/catalog/types";
import { SharePlot } from "./SharePlot";
import { deriveNeeds, priceDifference, headings, workSummary, type recommend, passes, plotHref, type Answers, type Limits, type ModelFacts } from "./soil";
import css from "./soil.module.css";

function difference(model: ModelFacts, base: ModelFacts, span: number | null) {
  const parts: string[] = [];
  const price=priceDifference(model,base);
  if(price) parts.push(price);
  if (span!==null) {
    const saved = passes(span,base.width!) - passes(span,model.width!);
    if (saved) parts.push(Math.abs(saved)+" გავლით "+(saved>0?"ნაკლები":"მეტი"));
  } else {
    const extra = Number((model.width!-base.width!).toFixed(2));
    if (extra) parts.push(Math.abs(extra)+" სმ-ით "+(extra>0?"ფართო":"ვიწრო"));
  }
  if (base.weight!==null && model.weight!==null) {
    const lighter = Number((base.weight-model.weight).toFixed(2));
    if (lighter) parts.push(Math.abs(lighter)+" კგ-ით "+(lighter>0?"მსუბუქი":"მძიმე"));
  }
  return parts.join(" · ");
}

type Advice = NonNullable<ReturnType<typeof recommend>>;
function Alternatives({changes,answers}: {changes:Advice["changes"];answers: Answers}) {
  return <div className={css.advice}>
    {changes.length ? <>
      <h3>რა შეიცვლება ერთი პირობის შეცვლით?</h3>
      <p>სხვა პირობები იგივე დარჩება.</p>
      <div className={css.alternatives}>
        {changes.map(({key,target,next,count})=><Link key={key} href={plotHref(next)}>
          {key==="budget" ? "ბიუჯეტი "+formatPrice(target)+"-მდე" :
            (key==="depth" ? "სიღრმე" : "სიგანე")+" მინ. "+target+" სმ"}
          <strong>{count} მოდელი →</strong>
        </Link>)}
      </div>
    </> : <p>ერთი პირობის შეცვლით შესაფერისი ზომის მოდელი ვერ ვიპოვეთ. გადაამოწმე ზომები ან დაგვიკავშირდი.</p>}
    {answers.plot==="rows" && (answers.width || answers.spacing) && <p>რიგებს შორის სამუშაო ზოლს უცვლელად ვტოვებთ.</p>}
    <Link href="/info/contact">მაღაზიასთან დაკავშირება</Link>
  </div>;
}

function FieldPasses({matches,span}: {matches:ModelFacts[];span:number}) {
  const widths = [...new Set(matches.map(m=>m.width!))].sort((a,b)=>b-a);
  return <details className={css.checks}>
    <summary>როგორ ითვლება გავლების რაოდენობა?</summary>
    <p>{span} მ სიგანის ნაკვეთს ვყოფთ ფრეზის მაქსიმალურ სამუშაო სიგანეზე და ვამრგვალებთ ზემოთ. თუ ზოლები ერთმანეთს ფარავს ან ნაკვეთზე დაბრკოლებებია, შეიძლება მეტი გავლა დაგჭირდეს.</p>
    <ul className={css.passes}>{widths.map(w=><li key={w}>
      <span>{w} სმ</span><strong>{passes(span,w)} გავლა</strong>
    </li>)}</ul>
  </details>;
}

type Props = {
  products: Product[];
  advice: Advice;
  answers: Answers;
  values: Limits;
};

export function PlotResults({ products,advice,answers,values }: Props) {
  const {picks,matches,changes}=advice;
  const {width,depth,budget} = values;
  const span=answers.plowing ? null : values.span;
  const rows = answers.plot==="rows";
  const first = answers.soil==="first" || answers.plowing;
  const labels = variantLabels(products);
  const byId = new Map(products.map(p=>[p.id,p]));
  const hasSize = width!==null || span!==null || depth!==null;

  const base = picks[0]?.model;
  const summary = [
    rows ? "რიგებს შორის" : "ღია ნაკვეთი", workSummary(answers),
    values.span && "ნაკვეთის სიგანე "+values.span+" მ",
    width && ("სიგანე " + (rows ? "მაქს. " : "მინ. ") + width + " სმ"),
    depth && "სიღრმე მინ. " + depth + " სმ",
    values.minBudget && "ფასი მინ. " + formatPrice(values.minBudget),
    budget && "ფასი მაქს. " + formatPrice(budget),
  ].filter(Boolean).join(" · ");
  const href = plotHref(answers);
  const compare = picks.length>1 || deriveNeeds(answers).excludeMini ? picks.map(p=>p.model) : matches.slice(0,3);
  return <>
    <div className={css.intro}>
      <div>
        <h2 id="task-products-title">{matches.length ? matches.length+" მოდელი ამ მონაცემებით" : "ამ პირობებით მოდელი ვერ მოიძებნა"}</h2>
        <p className={css.summary}>{summary}</p>
      </div>
      <nav className={css.links} aria-label="შედეგების მართვა">
        <a href="#plot-guide">პირობების შეცვლა</a>
        <SharePlot key={href} href={href}/>
      </nav>
    </div>
    {!matches.length ? <Alternatives changes={changes} answers={answers}/> : <>
      {(first || (rows && !width) || (!rows && !hasSize)) && <div className={css.advice}>
        {first && <p><strong>{answers.plowing ? "ხვნა გჭირდება?" : "მიწას პირველად ამუშავებ?"}</strong> ხვნისთვის მოდელის ვარგისიანობა და შესაბამისი გუთნის ფასი ცალკე გადაამოწმე. <Link href="/info/contact">მაღაზიასთან დაზუსტება</Link></p>}
        {rows && !width && <p>ჯერ არ ვიცით, რამდენი ადგილია რიგებს შორის. <a href="#plot-guide">გამოთვალე სამუშაო ზოლი</a> და სიიდან უფრო ფართო მოდელებს გამოვრიცხავთ.</p>}
        {!rows && !hasSize && !answers.plowing && <p><a href="#plot-guide">მიუთითე ნაკვეთის სიგანე</a> და ნახავ, რამდენი გავლა დაგჭირდება სხვადასხვა მოდელით.</p>}
      </div>}
      {matches.length>1 && picks.length>0 && <section className={css.picks} aria-label="რით განსხვავდება მოდელები">
        <div className={css.picksHeading}>
          <h3>{picks.length>1 ? "რით განსხვავდება მოდელები?" : "რომელი მოდელი გამოირჩევა?"}</h3>
          {picks.length>1 && <p>სხვაობა პირველ მოდელთან შედარებით</p>}
        </div>
        <ul className={css.options}>{picks.map(({model:m,reasons},i)=>{
          const p = byId.get(m.id)!;
          const passCount = span!==null ? passes(span,m.width!) : null;
          return <li key={m.id}>
            <div className={css.basis}>{reasons.map(r=>headings[r]).join(" · ")}</div>
            <div className={css.model}>
              <Link href={"/p/"+p.slug}>{labels.get(m.id) ?? p.name}</Link>
              <strong>{formatPrice(m.budget) ?? "ფასი დასაზუსტებელია"}</strong>
            </div>
            <p className={css.facts}>
              {passCount && <strong>დაახლოებით {passCount} გავლა</strong>}
              <span>ფრეზის კვალი {m.width} სმ{m.checkWidth && " · ფრეზის კომპლექტი გადაამოწმე"}</span>
              {m.horsepower && <span>{m.horsepower} ცხ.ძ.</span>}
              {m.depth && <span>სიღრმე {m.depth} სმ-მდე</span>}
              {m.weight!==null && <span>{m.weight} კგ</span>}
            </p>
            {rows && width!==null && <div className={css.strip} aria-hidden="true"><span style={{width:(m.width! / width * 100)+"%"}}/></div>}
            {i>0 ? <p className={css.delta}>{difference(m,base,span)}</p>
              : rows && width!==null && <p className={css.delta}>{m.width===width ? "კვალი ზოლის მთელ სიგანეს ფარავს" :
                  "შენს ზოლზე "+Number((width-m.width!).toFixed(2))+" სმ-ით ვიწრო კვალი"}</p>}
          </li>;
        })}</ul>
      </section>}
      {span!==null && <FieldPasses span={span} matches={matches}/>}
      <nav className={css.links} aria-label="მოდელების შედარება">
        {compare.length>1 && <Link className={css.compare} href={comparisonHref(compare.map(p=>p.id))}>
          {picks.length>1 ? "ამ "+compare.length+" მოდელის შედარება" :
            matches.length>3 ? "პირველი სამი მოდელის შედარება" : "მოდელების შედარება"}</Link>}
        {matches.length>1 && <a href="#matched-list">სრული სია ({matches.length})</a>}
      </nav>
      <p className={css.caveat}>შედარება ეყრდნობა გამოქვეყნებულ მონაცემებს. {rows && "ცალკე გადაამოწმე მოტობლოკის სრული სიგანე. "}
        {depth && "სიღრმე კატალოგში მითითებული მაქსიმუმია. "}
        {answers.soil==="worked" && "გაარკვიე, რომელი ფრეზები შედის ფასში."}</p>
    </>}
  </>;
}
