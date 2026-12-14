"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Price } from "@/components/Price";
import { VoiceSearch } from "@/components/VoiceSearch";
import type { ContactPresentation } from "@/lib/contact-presentation";
import { formatPrice } from "@/lib/format";
import { Arrow } from "./Brand";
import { usePlotMeaning } from "./usePlotMeaning";
import { applyMeaning } from "./plot-meaning";
import { SharePlot } from "./SharePlot";
import { coverageExample, nextTopic, options, explanation, plantingNames, question } from "./plot-context";
import { followUp, rowDistance, understandPlot } from "./plot-dictation";
import { directions, offers, minimumPrice, soilRecommendation, soilComparison, type Example, type PlotStep as Step } from "./plot-offers";
import { type Answers, checkCentimetres, validatePlot, headings, priceDifference, plotHref, largeArea } from "./soil";
import { pendingMeasure, measureError, measurements, plotLink } from "./plot-state";
import css from "./soil.module.css";

const other={
  water:["წყლის გადატუმბვა","წყლის ტუმბოს შესარჩევად შეადარე სიმაღლე, მანძილი და საჭირო ნაკადი.","/choose/water"],
  spray:["მცენარეების შესხურება","შესაწამლად შეადარე ავზის მოცულობა და სავსე აპარატის წონა.","/choose/spray"],
  power:["ელექტროენერგია","გენერატორის შესარჩევად გაითვალისწინე ერთდროულად ჩართული მოწყობილობების სიმძლავრე.","/choose/power"],
  tractor:["ტრაქტორი","კატალოგში ტრაქტორები არ გვაქვს. თუ ყიდვას აპირებ, ხელმისაწვდომობა მაღაზიასთან დააზუსტე.","/info/contact","დაუკავშირდი მაღაზიას"],
  tractorService:["ტრაქტორის დაქირავება","ტრაქტორის მომსახურების ფასი კატალოგში არ გვაქვს. ადგილობრივად შეადარე ერთი ჰექტრის დამუშავებისა და ტრანსპორტირების ხარჯი.","/info/contact","დაუკავშირდი მაღაზიას"],
} as const;

function selections(c:Step) {
  const items:[keyof Step,string][]=[];
  if (c.area) items.push(["area",c.area.label]);
  if (c.idleYears) items.push(["idleYears",c.idleYears+" წელი დაუმუშავებელი"]);
  if(c.plow) items.push(["plow","ხვნა"]);
  if(c.heavySoil) items.push(["heavySoil","მძიმე მიწა"]);
  if(c.demand && !(c.heavySoil && c.demand==="heavy")) items.push(["demand",c.demand==="heavy"?"მეტი წონა":"მეტი სიმძლავრე"]);
  if(c.light) items.push(["light","მსუბუქი მოდელი"]);
  if(c.noTiller) items.push(["noTiller","მოტობლოკის გარეშე"]);
  if(c.soil && c.soil!=="unknown") items.push(["soil",c.soil==="worked"?"დამუშავებული მიწა":"პირველი დამუშავება"]);
  if (c.noGrass) items.push(["noGrass","თიბვის გარეშე"]);
  if (c.cover==="grass" || c.goal==="mow") items.push(["cover","ბალახი"]);
  else if (c.cover==="brush") items.push(["cover","ბუჩქები"]);
  if (c.goal==="prepare") items.push(["goal",c.planting ? plantingNames[c.planting] : "მიწის დამუშავება"]);
  if (c.goal==="travel") items.push(["goal","გადაადგილება"]);
  if (c.goal==="rows") items.push(["goal","რიგებს შორის"]);
  if (c.scope) items.push(["scope",c.scope==="whole" ? "მთელი ნაკვეთი" : c.workArea ? "ვამუშავებ "+c.workArea.label : "ნაკვეთის ნაწილი"]);
  if (c.cut) items.push(["cut",options.cut.find(([key])=>key===c.cut)![1]]);
  if (c.spacing) items.push(["spacing","რიგები "+c.spacing+" სმ"]);
  if (c.margin) items.push(["margin","თითო მხარეს "+c.margin+" სმ"]);
  if (c.span) items.push(["span","ნაკვეთი "+c.span+" მ"]);
  if (c.width) items.push(["width","ფრეზი "+c.width+" სმ"]);
  if (c.depth) items.push(["depth","სიღრმე "+c.depth+" სმ"]);
  if (c.minBudget) items.push(["minBudget",c.minBudget+" ₾-დან"]);
  if (c.budget) items.push(["budget",c.budget+" ₾-მდე"]);
  return items;
}

const starterChoices=[
  ["მიწის დამუშავება","მოტობლოკები",{goal:"prepare"}],
  ["თიბვა","ცელები და სათიბები",{goal:"mow",cover:"grass"}],
  ["წყლის გადატუმბვა","წყლის ტუმბოები",{task:"water"}],
  ["შეწამვლა","შემასხურებლები",{task:"spray"}],
] as const;
export function PlotStarters({choose}:{choose:(step:Step)=>void}) {
  return <div className={css.starters}>
    <h2>ან აირჩიე საქმე</h2>
    <div className={css.suggestions}>{starterChoices.map(([title,caption,step])=>
      <button type="button" key={title} onClick={()=>choose({...step})}><b>{title} <Arrow/></b><span>{caption}</span></button>
    )}</div>
  </div>;
}

function Suggestions({items,all,heading,current,minimum,changes,contact}:{
  items:Example[];all:Example[];heading:string;current:Step;minimum:number|null; changes:ReturnType<typeof soilRecommendation>["changes"];contact:ContactPresentation;
}) {
  const [expanded,setExpanded]=useState(false);
  const summary=selections(current).map(([,label])=>label).join(", ");
  const shown=expanded ? all : items;
  const comparison=soilComparison(current,shown);
  const base=items[0]?.model;
  const sameKind=shown.every(item=>item.kind===shown[0]?.kind);
  return <section id="plot-suggestions" className={css.recommendations} aria-label="შემოთავაზებული ტექნიკა">
    <h2 aria-live="polite">{heading}</h2>
    {shown.length>0 ? <ul className={css.suggestions}>{shown.map(item=>{
      const [label,reason]=directions[item.kind];
      const detail=comparison?.details.get(item.href);
      const m=item.model;
      const reasonLabel=item.reasons?.map(reason=>headings[reason]).join(" · ");
      const delta=sameKind && !expanded && base && m ? priceDifference(m,base) : undefined;
      return <li key={item.href}><Link prefetch={false} href={item.href} className={css.product} data-kind={item.kind}>
        {item.photo && <span className={css.picture}><Image src={item.photo} alt="" fill sizes="(max-width: 600px) 100px, 156px"/></span>}
        <div>
          {(!sameKind || (!expanded && reasonLabel)) && <strong className={css.tradeoff}>{sameKind ? reasonLabel : label}</strong>}
          <h3>{item.name}<Arrow diagonal/></h3>
          <p>{current.plow && m?.width ? "ფრეზის სიგანე · "+m.width+" სმ" : sameKind && item.fact ? item.fact : reason}
            {m && <span className={css.spec}>{[!sameKind && m.width && m.width+" სმ",m.horsepower && m.horsepower+" ცხ.ძ.",m.weight && m.weight+" კგ",item.reasons?.includes("depth") && m.depth && "სიღრმე "+m.depth+" სმ-მდე"].filter(Boolean).join(" · ")}</span>}
            {m?.checkWidth && <span className={css.spec}>დააზუსტე, რომელი ფრეზებით მიიღება {m.width} სმ.</span>}
            {detail?.distance && <b className={css.distance}>გასავლელი გზა ≈ {detail.distance}</b>}
          </p>
          <Price price={item.price}/>
          {delta && <span className={css.spec}>პირველთან შედარებით {delta}</span>}
        </div>
      </Link></li>;
    })}</ul> : <div className={css.noMatch}>
      <p>ამ პირობებით შესაფერისი მოდელი ვერ ვიპოვეთ.</p>
      {minimum!==null && current.budget && minimum>Number(current.budget) &&
        <p>სხვა პირობების გათვალისწინებით ყველაზე დაბალი ფასი {formatPrice(minimum)}-ია.</p>}
      {(current.goal==="prepare" || current.goal==="rows") && <div className={css.alternatives}>{changes.map(({key,next,target,count})=>
        <Link key={key} href={plotHref(next)}>{key==="budget" ? "ბიუჯეტი "+formatPrice(target)+"-მდე" :
          (key==="depth" ? "სიღრმე" : "სიგანე")+" მინ. "+target+" სმ"} <strong>{count} მოდელი →</strong></Link>)}</div>}
      <nav className={css.links}>
        {contact.phone && <a href={contact.phone.href}>დარეკე · {contact.phone.label}</a>}
        {contact.email && <a href={contact.email.href+"?body="+encodeURIComponent("გამარჯობა, ტექნიკის შერჩევა მინდა. "+summary)}>მოგვწერე პირობებით</a>}
        <Link href="/info/contact">კონტაქტი</Link>
      </nav>
    </div>}
    {comparison?.area && <p className={css.estimate}>მანძილი მაქსიმალური სამუშაო სიგანით დავთვალეთ. მობრუნებები და ზოლების გადაფარვა გზას გაზრდის.</p>}
    {current.goal==="prepare" && items[0]?.reasons?.includes("fit") && (current.heavySoil || current.demand || current.plow || current.soil==="first") &&
      <p className={css.estimate}>ამ პირობებში არჩევანი შეზღუდულია. ყიდვამდე მაღაზიასთან დააზუსტე, გამოდგება თუ არა მოდელი შენი სამუშაოსთვის.</p>}
    {all.length>items.length && <button type="button" className={css.more} aria-expanded={expanded} onClick={()=>{
      setExpanded(!expanded);
      if(expanded) document.getElementById("plot-suggestions")?.scrollIntoView({block:"start"});
    }}>{expanded?"მოკლე სია":(current.plow || current.heavySoil || current.demand || current.soil==="first" ? "ყველა მოდელი შესადარებლად (" : "ყველა შესაბამისი მოდელი (")+all.length+")"}</button>}
  </section>;
}

export function PlotDialogue({current,ready,apply,examples,reset,back,change,contact}:{
  current:Step; ready:boolean; apply:(fields:Answers)=>void;examples:Example[];reset:()=>void;
  back?:()=>void;change:(next:Step)=>void;contact:ContactPresentation;
}) {
  const [recording,setBusy]=useState(false);
  const {thinking,interpret}=usePlotMeaning(plotLink(current));
  const busy=recording || thinking;
  const [notice,setNotice]=useState("");
  const [reply,setReply]=useState("");
  const [writing,setWriting]=useState(false);
  const topic=nextTopic(current);
  const rows=current.goal==="rows";
  const measure=pendingMeasure(current);
  const unclear=current.goal==="prepare" && current.uncertainArea;
  const route=current.task && other[current.task];
  const title=route ? route[0] : unclear ? "რომელი ფართობი იგულისხმე?" : topic ? question(topic) :
    measure==="spacing" ? "რამდენი სანტიმეტრია რიგებს შორის?" : measure==="margin" ? "რამდენ სანტიმეტრს დატოვებ თითო მხარეს?" :
    rows ? "სამუშაო ზოლი" : current.plow ? "ხვნა და გუთნის შერჩევა" : current.goal==="travel" ? "ნაკვეთის შემოვლა" : current.goal==="prepare" ? "რატომ მოტობლოკი?" :
    current.cover==="brush" ? "ნაკვეთის გაწმენდა" : "ბალახის მოთიბვა";
  const example=current.goal==="mow" ? coverageExample(current) : undefined;
  const data=measurements(current);
  const error=measureError(current);
  const width=rows && !measure ? validatePlot(data).values?.width : null;
  const matches=measure || error ? [] : offers(current,examples);
  const all=measure || error ? [] : offers(current,examples,current.budget,undefined,true);
  const area=current.scope==="part" ? current.workArea : current.area;
  const refine=current.goal==="prepare" && current.area && !current.scope && !route;
  const askSoil=current.goal==="prepare" && current.planting && !current.plow && !current.soil && !unclear && !route &&
    !current.idleYears && !current.heavySoil && current.scope!=="part" && matches.length>0;
  const chips=selections(current);
  const reasons=route ? route[1] : measure==="spacing" ? "ყველაზე ვიწრო მანძილით გამოვთვლით, რა სიგანის ფრეზი ჩაეტევა." :
    measure==="margin" ? "ამ მანძილს ორივე მხარეს გამოვაკლებთ და დარჩენილ ზოლს ფრეზის სიგანეს შევადარებთ." :
    rows ? "პირველად გაჩვენებთ ყველაზე ფართო ფრეზს, რომელიც ზოლში ეტევა. მოტობლოკის სრული სიგანე ცალკე გადაამოწმე." : explanation(current);

  function choose(patch:Step) {
    const next={...current,...patch};
    if(patch.light && next.demand==="heavy") delete next.demand;
    if(patch.demand==="heavy" && !patch.heavySoil && !patch.light) delete next.light;
    if(patch.noTiller && (next.goal==="prepare" || next.goal==="rows")) next.goal="unsure";
    else if(patch.goal==="prepare" || patch.goal==="rows") delete next.noTiller;
    if(patch.spacing || patch.margin) delete next.width;
    if(patch.width) {delete next.spacing;delete next.margin;}
    if (patch.area) delete next.uncertainArea;
    if (patch.uncertainArea) delete next.area;
    if (patch.goal && patch.goal!=="prepare") delete next.planting;
    if ((patch.goal && patch.goal!=="prepare" && patch.goal!=="rows") || (patch.soil==="worked" && !patch.plow)) delete next.plow;
    if (patch.goal && patch.goal!==current.goal) {
      for(const key of ["cut","scope","spacing","margin","width","span","depth"] as const) if(!patch[key]) delete next[key];
    }
    if (next.scope!=="part" || (patch.area && !patch.workArea)) delete next.workArea;
    if (patch.goal==="mow" && !patch.cover) next.cover="grass";
    if (patch.goal==="travel") {delete next.cover;delete next.density;}
    if(patch.goal || patch.cover) delete next.task;
    if(patch.noGrass) {
      delete next.cover;delete next.cut;delete next.density;
      if(next.goal==="mow") {delete next.goal;delete next.scope;}
    } else if(patch.cover==="grass" || patch.goal==="mow") delete next.noGrass;
    if(patch.task) return change({area:next.area,task:patch.task,budget:next.budget,minBudget:next.minBudget});
    const invalid=measureError(next);
    if(invalid) return setNotice(invalid);
    if(plotLink(next)===plotLink(current)) return setNotice("ეს პირობა უკვე გავითვალისწინეთ.");
    change(next);
  }
  function remove(key:keyof Step) {
    const next={...current};
    delete next[key];
    if(key==="heavySoil" && next.demand==="heavy") delete next.demand;
    if (key==="scope" || key==="goal") delete next.workArea;
    if (key==="spacing") delete next.margin;
    if (key==="cover") {
      delete next.density;
      if (next.goal==="mow") {delete next.goal;delete next.scope;delete next.cut;}
    }
    if (key==="cut") delete next.scope;
    if (key==="goal") {
      for(const k of ["planting","scope","spacing","margin","depth","width","span","soil","demand","light","heavySoil","plow"] as const) delete next[k];
    }
    change(next);
  }
  function answer(raw:string,voice=false) {
    setNotice("");
    interpret(raw,voice,current,facts=>finish(raw,facts));
  }
  function finish(raw:string,facts:unknown) {
    const value=measure && rowDistance(raw,measure);
    if (measure && value) {
      const issue=checkCentimetres(Number(value),measure);
      if(issue) return setNotice(issue);
      return choose({[measure]:value});
    }
    const {fields,guided,note}=understandPlot(raw);
    const local=followUp(current,topic??"goal",raw);
    const uncertainSoil=askSoil && /^არ ვიცი[.!?]*$/.test(raw.trim());
    const patch=uncertainSoil ? {soil:"unknown" as const} : local;
    if (!guided) return setNotice(note);
    if (measure && !patch && !fields.budget && !fields.spacing && !fields.margin && !facts) {
      return setNotice(checkCentimetres(Number(raw.trim().replace(",",".")),measure) ?? "მიუთითე მანძილი სანტიმეტრებში.");
    }

    const step:Step={...patch};
    for(const key of ["budget","minBudget","spacing","margin","depth","span","width"] as const) if(fields[key]) step[key]=fields[key];
    if(fields.spacing || fields.margin) step.goal="rows";
    if(fields.soil) step.soil=fields.soil;
    const parsed=applyMeaning(raw,step,facts,current);
    if(!Object.keys(parsed).length) {
      if(measure) return setNotice(checkCentimetres(Number(raw.trim().replace(",",".")),measure) ?? "მიუთითე მანძილი სანტიმეტრებში.");
      return setNotice("პირობა ვერ ამოვიცანით. შეგიძლია სხვა სიტყვებით აღწერო.");
    }
    if(askSoil && parsed.goal==="unsure" && parsed.soil) delete parsed.goal;
    choose(parsed);
  }

  return <div className={css.conversation}>
    <section aria-label="ნაკვეთის დაზუსტება" className={css.dialogue}>
      {chips.length>0 && <div className={css.tags} aria-label="შერჩევის პირობები">{chips.map(([key,label])=>
        <button key={key} type="button" onClick={()=>remove(key)} aria-label={"წაშლა — "+label} disabled={busy}>{label}<span aria-hidden="true">×</span></button>)}</div>}
      <div aria-live="polite">
        <h2>{askSoil ? "მიწა უკვე მოხნულია?" : title}</h2>
        {unclear && <p>ჩანაწერში წერია „{unclear.heard}“. ფართობი გასავლელი მანძილის დასათვლელად გვჭირდება.</p>}
        <p>{askSoil ? (current.planting==="vineyard" ? "ვაზის დარგვამდე " : current.planting==="corn" ? "დათესვამდე " : "დარგვამდე ")+"მიწის გაფხვიერებისთვის ამ მოდელებს გთავაზობთ. პირველი ხვნა შეიძლება ცალკე დაგჭირდეს." : reasons}</p>
        {current.goal==="prepare" && (current.plow || current.soil!=="worked") && area && area.sqm>=largeArea && <p className={css.example}>
          {current.scope ? "ყიდვამდე ტრაქტორის დაქირავების ფასიც შეადარე." : "თუ მთელ ნაკვეთს ამუშავებ, ტრაქტორის დაქირავების ფასიც შეადარე."}
        </p>}
        {current.plow && contact.phone && <p><a href={contact.phone.href}>გუთნის დაზუსტება · {contact.phone.label}</a></p>}
        {example && <p className={css.example}>{example}</p>}
      </div>
      {askSoil && <div className={css.answers}>
        <button type="button" disabled={busy} onClick={()=>choose({soil:"worked"})}>უკვე მოხნულია</button>
        <button type="button" disabled={busy} onClick={()=>choose({soil:"first"})}>მოსახნავია</button>
        <button type="button" disabled={busy} onClick={()=>choose({soil:"unknown"})}>არ ვიცი</button>
      </div>}
      {unclear ? <div className={css.answers}>
        {unclear.choices.map(area=><button type="button" disabled={busy} key={area.sqm} onClick={()=>choose({area})}>{area.label}</button>)}
      </div> : refine ? <div className={askSoil ? css.refineArea : css.answers}>
        {askSoil && <span>თუ მთელ ნაკვეთს არ ამუშავებ</span>}
        <button type="button" disabled={busy} onClick={()=>choose({scope:"part"})}>მხოლოდ ნაწილზე</button>
        <button type="button" disabled={busy} onClick={()=>choose({goal:"rows"})}>რიგებს შორის</button>
      </div> : topic && !askSoil && <div className={css.answers}>
        {options[topic].map(([value,label])=>(current.noGrass && value==="mow") || (current.noTiller && value==="prepare") ? null :
          <button type="button" key={value} disabled={busy} onClick={()=>choose(value==="rows" ? {goal:"rows"} :
            topic==="cut" ? {goal:"mow",cut:value as Step["cut"]} : {[topic]:value})}>{label}</button>)}
      </div>}
      {width && current.spacing && <p>{current.spacing} − 2 × {current.margin} = <strong>{width} სმ</strong></p>}
      {(writing || measure) && <form className={css.reply} onSubmit={e=>{e.preventDefault();answer(reply);}}>
        <input aria-label={measure ? title : "პასუხი"} inputMode={measure ? "decimal" : "text"} placeholder={measure ? "სმ" : "რა გინდა შეცვალო?"}
          disabled={busy} autoFocus={writing} value={reply} onChange={e=>{setReply(e.target.value);setNotice("");}} maxLength={measure ? 64 : 600} required/>
        <button type="submit" disabled={busy || !reply.trim()} aria-label="პასუხის დამატება"><Arrow/></button>
      </form>}
      <div className={css.voiceActions}>
        {thinking && <span role="status">ვაზუსტებთ პირობებს…</span>}
        {ready && !thinking && <VoiceSearch plot plotLabel={unclear || topic || measure ? "ხმით პასუხი" : "ხმით დამატება"} onBusy={setBusy} onText={text=>answer(text,true)}/>}
        {!measure && !busy && <button type="button" className={css.write} onClick={()=>setWriting(!writing)} aria-label={writing ? "გაუქმება" : "ტექსტით პასუხი"}>{writing ? "გაუქმება" : "ტექსტით"}</button>}
      </div>
      {(notice || error) && <p role="status">{notice || error}</p>}
      <div className={css.tools}>
        {matches.length>0 && <button className={css.jump} type="button" onClick={()=>document.getElementById("plot-suggestions")?.scrollIntoView()}>{matches.length} ვარიანტი ↓</button>}
        {back && <button type="button" disabled={busy} onClick={back}>უკან</button>}
        {(current.goal==="prepare" || rows) && <button type="button" disabled={busy} onClick={()=>apply(data)}>{width ? "ფორმაში გადატანა" : "ზომების მითითება"}</button>}
        <button type="button" disabled={busy} onClick={reset}>თავიდან</button>
      </div>
    </section>
    <div className={css.outcome}>
      {route ? <Link href={route[2]} className={css.route}>{route.length===4 ? route[3] : route[0]} <Arrow/></Link> :
        !measure && !error && <Suggestions items={matches} all={all} current={current} contact={contact}
          changes={!matches.length ? soilRecommendation(current,examples).changes : []}
          minimum={!matches.length ? minimumPrice(current,examples) : null}
          heading={rows && width ? "სამუშაო ზოლი "+width+" სმ" :
            current.goal==="prepare" && (current.plow || current.soil==="first") ? "მოტობლოკები შესადარებლად" :
            current.goal==="travel" ? "ნაკვეთის შემოსავლელად" :
            current.goal==="prepare" && current.cover==="grass" ? "თიბვა და მიწის მომზადება" :
            current.goal==="prepare" && area ? "ერთი დამუშავება · "+area.label :
            current.goal==="prepare" ? "მიწის გასაფხვიერებლად" :
            current.cover==="grass" ? "ბალახის მოსათიბად" : "რა შეიძლება გამოგადგეს"}/>}
      <SharePlot href={plotLink(current)}/>
    </div>
  </div>;
}
