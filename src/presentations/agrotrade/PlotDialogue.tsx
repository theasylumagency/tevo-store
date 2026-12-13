"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { Price } from "@/components/Price";
import { VoiceSearch } from "@/components/VoiceSearch";
import { Arrow } from "./Brand";
import { coverageExample, nextTopic, options, explanation, plantingNames, question, type PlotContext } from "./plot-context";
import { followUp, rowDistance, understandPlot } from "./plot-dictation";
import { directions, offers, soilComparison, type Example } from "./plot-offers";
import { type Answers, initialPlot, validatePlot } from "./soil";
import css from "./soil.module.css";

type Step = PlotContext & { spacing?:string; margin?:string; budget?:string };

function selections(c:Step) {
  const items:[keyof Step,string][]=[];
  if (c.area) items.push(["area",c.area.label]);
  if (c.idleYears) items.push(["idleYears",c.idleYears+" წელი დაუმუშავებელი"]);
  if (c.cover==="grass" || c.goal==="mow") items.push(["cover","ბალახი"]);
  else if (c.cover==="brush") items.push(["cover","ბუჩქები"]);
  if (c.goal==="prepare") items.push(["goal",c.planting ? plantingNames[c.planting] : "მიწის დამუშავება"]);
  if (c.goal==="travel") items.push(["goal","გადაადგილება"]);
  if (c.goal==="rows") items.push(["goal","რიგებს შორის"]);
  if (c.scope) items.push(["scope",c.scope==="whole" ? "მთელი ნაკვეთი" : c.workArea ? "ვამუშავებ "+c.workArea.label : "ნაკვეთის ნაწილი"]);
  if (c.cut) items.push(["cut",options.cut.find(([key])=>key===c.cut)![1]]);
  if (c.spacing) items.push(["spacing",c.spacing+" სმ"]);
  if (c.budget) items.push(["budget",c.budget+" ₾-მდე"]);
  return items;
}

export function Suggestions({items,heading,comparison}:{items:Example[];heading:string;comparison?:ReturnType<typeof soilComparison>}) {
  const sameKind=items.length>1 && items.every(item=>item.kind===items[0].kind);
  return <section id="plot-suggestions" className={css.recommendations} aria-label="შემოთავაზებული ტექნიკა">
    <h2 aria-live="polite">{heading}</h2>
    {items.length>0 ? <ul className={css.suggestions}>{items.map(item=>{
      const [label,reason]=directions[item.kind];
      const detail=comparison?.details.get(item.href);
      return <li key={item.href}><Link prefetch={false} href={item.href} className={css.product} data-kind={item.kind}>
        {item.photo && <span className={css.picture}><Image src={item.photo} alt="" fill sizes="(max-width: 600px) 100px, 156px"/></span>}
        <div>
          {detail && <strong className={css.tradeoff}>{detail.reason}</strong>}
          <h3>{sameKind || detail ? item.name : label}<Arrow diagonal/></h3>
          <p>{(sameKind || detail) && item.fact ? item.fact : reason}
            {detail?.distance && <b className={css.distance}>გასავლელი გზა ≈ {detail.distance}</b>}
          </p>
          {!sameKind && !detail && item.width && <span>სამუშაო სიგანე {item.width} სმ-მდე</span>}
          {!sameKind && !detail && <span>{item.name}</span>}
          <Price price={item.price}/>
        </div>
      </Link></li>;
    })}</ul> : <p>ამ პირობებით შესაფერისი მოდელი ვერ შევარჩიეთ. <Link href="/info/contact">მაღაზიასთან დაკავშირება</Link></p>}
    {comparison?.area && <p className={css.estimate}>მანძილი მაქსიმალური სამუშაო სიგანით დავთვალეთ. მობრუნებები და ზოლების გადაფარვა გზას გაზრდის.</p>}
  </section>;
}

export function PlotDialogue({context,ready,apply,examples,budget,reset}:{
  context:PlotContext; ready:boolean; apply:(fields:Partial<Answers>)=>void;
  examples:Example[]; budget?:string; reset:()=>void;
}) {
  const [history,setHistory]=useState<Step[]>([{...context,budget}]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [reply,setReply]=useState("");
  const [writing,setWriting]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);
  const current=history[history.length-1];
  const topic=nextTopic(current);
  const rows=current.goal==="rows";
  const measure=rows ? !current.spacing ? "spacing" : !current.margin ? "margin" : null : null;
  const unclear=current.goal==="prepare" && current.uncertainArea;
  const title=unclear ? "რომელი ფართობი იგულისხმე?" : topic ? question(topic) : measure==="spacing" ? "რამდენი სანტიმეტრია რიგებს შორის?" :
    measure==="margin" ? "რამდენ სანტიმეტრს დატოვებ თითო მხარეს?" : rows ? "სამუშაო ზოლი" :
    current.goal==="travel" ? "ნაკვეთის შემოვლა" : current.goal==="prepare" ? "რატომ მოტობლოკი?" :
    current.cover==="brush" ? "ნაკვეთის გაწმენდა" : "ბალახის მოთიბვა";
  const example=current.goal==="mow" ? coverageExample(current) : undefined;
  const width=rows && !measure ? validatePlot({...initialPlot,spacing:current.spacing!,margin:current.margin!}).values?.width : null;
  const matches=offers(current,examples,current.budget,width);
  const comparison=soilComparison(current,matches);
  const refine=current.goal==="prepare" && current.area && !current.scope;
  const chips=selections(current);
  const reasons=measure==="spacing" ? "ყველაზე ვიწრო მანძილით გამოვთვლით, რა სიგანის ფრეზი ჩაეტევა." :
    measure==="margin" ? "ორივე მხარეს დატოვებულ ადგილს რიგებს შორის მანძილს გამოვაკლებთ." :
    rows ? "ვადარებთ ფრეზის სამუშაო სიგანეს. მოტობლოკის სრული სიგანე ცალკე გადაამოწმე." : explanation(current);

  function go(steps:Step[]) {
    setHistory(steps); setReply(""); setWriting(false); setNotice("");
    requestAnimationFrame(()=>{
      heading.current?.focus({preventScroll:true});
      const panel=heading.current?.closest("section");
      if (panel && panel.getBoundingClientRect().top<0) panel.scrollIntoView({block:"start",behavior:"instant"});
    });
  }
  function choose(patch:Step) {
    const next={...current,...patch};
    if (patch.area) delete next.uncertainArea;
    if (patch.uncertainArea) delete next.area;
    if (patch.goal && patch.goal!=="prepare") delete next.planting;
    if (patch.goal && patch.goal!==current.goal) {
      if (!patch.cut) delete next.cut;
      if (!patch.scope) delete next.scope;
      if (!patch.spacing) { delete next.spacing; delete next.margin; }
    }
    if (next.scope!=="part" || (patch.area && !patch.workArea)) delete next.workArea;
    if (patch.goal==="mow" && !patch.cover) next.cover="grass";
    if (patch.goal==="travel") {delete next.cover;delete next.density;}
    go([...history,next]);
  }
  function remove(key:keyof Step) {
    const next={...current};
    delete next[key];
    if (key==="scope" || key==="goal") delete next.workArea;
    if (key==="spacing") delete next.margin;
    if (key==="cover") {
      delete next.density;
      if (next.goal==="mow") {delete next.goal;delete next.scope;delete next.cut;}
    }
    if (key==="cut") delete next.scope;
    if (key==="goal") {delete next.planting;delete next.scope;delete next.spacing;delete next.margin;}
    go([...history,next]);
  }
  function answer(raw:string) {
    const value=measure && rowDistance(raw,measure);
    if (measure && value) {
      if (measure==="margin") {
        const {error}=validatePlot({...initialPlot,spacing:current.spacing!,margin:value});
        if (error) return setNotice(error);
      }
      choose({[measure]:value});
      return;
    }
    const {fields}=understandPlot(raw);
    const patch=followUp(current,topic??"goal",raw);
    if (fields.spacing && fields.margin) {
      const {error}=validatePlot({...initialPlot,spacing:fields.spacing,margin:fields.margin});
      if (error) return setNotice(error);
    }
    if (!patch && !fields.budget && !fields.spacing && !fields.margin) {
      setNotice(measure ? "მითხარი მანძილი ან აირჩიე სხვა საქმე." : "„"+raw+"“ — არჩევანი უცვლელია. შეგიძლია საქმე სხვა სიტყვებით აღწერო.");
      return;
    }
    const {budget,spacing,margin}=fields;
    choose({...patch,...(budget && {budget}),...(spacing && {goal:"rows" as const,spacing}),...(margin && {margin})});
  }

  return <div className={css.conversation}>
    <section aria-label="ნაკვეთის დაზუსტება" className={css.dialogue}>
      {chips.length>0 && <div className={css.tags} aria-label="შერჩევის პირობები">{chips.map(([key,label])=>
        <button key={key} type="button" onClick={()=>remove(key)} aria-label={"წაშლა — "+label} disabled={busy}>{label}<span aria-hidden="true">×</span></button>)}</div>}
      <div aria-live="polite">
        <h2 ref={heading} tabIndex={-1}>{title}</h2>
        {unclear && <p>ჩანაწერში წერია „{unclear.heard}“. ფართობი გასავლელი მანძილის დასათვლელად მჭირდება.</p>}
        {(!unclear || current.goal==="prepare") && <p>{reasons}</p>}
        {comparison?.area && comparison.area.sqm>=10000 && <p className={css.example}>
          {current.scope ? "ყიდვამდე ტრაქტორის დაქირავების ფასიც შეადარე." : "თუ მთელ ნაკვეთს ამუშავებ, ტრაქტორის დაქირავების ფასიც შეადარე."}
        </p>}
        {example && <p className={css.example}>{example}</p>}
      </div>
      {unclear ? <div className={css.answers}>
        {unclear.choices.map(area=><button type="button" disabled={busy} key={area.sqm} onClick={()=>choose({area})}>{area.label}</button>)}
      </div> : refine ? <div className={css.answers}>
        <button type="button" disabled={busy} onClick={()=>choose({scope:"part"})}>მხოლოდ ნაწილზე</button>
        <button type="button" disabled={busy} onClick={()=>choose({goal:"rows"})}>რიგებს შორის</button>
      </div> : topic && <div className={css.answers}>
        {options[topic].map(([value,label])=><button type="button" key={value} disabled={busy}
          onClick={()=>choose(value==="rows" ? {goal:"rows"} : topic==="cut" ? {goal:"mow",cut:value as Step["cut"]} :
            {[topic]:value})}>{label}</button>)}
      </div>}
      {width && <div>
        <p>{current.spacing} − 2 × {current.margin} = <strong>{width} სმ</strong></p>
        <button type="button" className={css.write} onClick={()=>apply({plot:"rows",spacing:current.spacing,margin:current.margin,budget:current.budget??""})}>ფორმაში გადატანა</button>
      </div>}
      {(writing || measure) && <form className={css.reply} onSubmit={e=>{e.preventDefault();answer(reply);}}>
        <input aria-label={measure ? title : "პასუხი"} inputMode={measure ? "decimal" : "text"} placeholder={measure ? "სმ" : "დამიწერე, რა გინდა შეცვალო…"}
          disabled={busy} autoFocus={writing} value={reply} onChange={e=>setReply(e.target.value)} maxLength={measure ? 12 : 600} required/>
        <button type="submit" disabled={busy || !reply.trim()} aria-label="პასუხის დამატება"><Arrow/></button>
      </form>}
      <div className={css.voiceActions}>
        {ready && <VoiceSearch plot plotLabel={unclear || topic || measure ? "ხმით პასუხი" : "ხმით დამატება"} onBusy={setBusy} onText={answer}/>}
        {!measure && !busy && <button type="button" className={css.write} onClick={()=>setWriting(!writing)} aria-label={writing ? "გაუქმება" : "ტექსტით პასუხი"}>{writing ? "გაუქმება" : "ტექსტით"}</button>}
      </div>
      {notice && <p role="status">{notice}</p>}
      <div className={css.tools}>
        {matches.length>0 && <a href="#plot-suggestions">{matches.length} ვარიანტი ↓</a>}
        {history.length>1 && <button type="button" disabled={busy} onClick={()=>go(history.slice(0,-1))}>უკან</button>}
        {(current.goal==="prepare" || (rows && measure)) && <button type="button" disabled={busy} onClick={()=>apply({plot:rows?"rows":"open",budget:current.budget??"",...(current.spacing && {spacing:current.spacing})})}>ზომების მითითება</button>}
        <button type="button" disabled={busy} onClick={reset}>თავიდან</button>
      </div>
    </section>
    <Suggestions items={matches} comparison={comparison} heading={rows && width ? "სამუშაო ზოლი "+width+" სმ" : current.goal==="travel" ? "ნაკვეთის შემოსავლელად" :
      current.goal==="prepare" && current.cover==="grass" ? "თიბვა და მიწის მომზადება" :
      comparison?.area ? "ერთი დამუშავება · "+comparison.area.label :
      comparison ? "მიწის გასაფხვიერებლად" :
      !rows && current.cover==="grass" && current.goal!=="prepare" ? "ბალახის მოსათიბად" : "რა შეიძლება გამოგადგეს"}/>
  </div>;
}
