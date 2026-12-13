"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { VoiceSearch } from "@/components/VoiceSearch";
import { Arrow } from "./Brand";
import { coverageExample, nextTopic, options, grassAdvice, question, type PlotContext } from "./plot-context";
import { followUp, rowDistance } from "./plot-dictation";
import { type Answers, initialPlot, validatePlot } from "./soil";
import css from "./soil.module.css";

type Step = PlotContext & { spacing?:string; margin?:string };

function advice(current:PlotContext) {
  const {cover,goal,scope}=current;
  if (cover==="unknown") return "ჯერ დაათვალიერე ნაკვეთი. ნახე, სად არის ბალახი, სად არის ბუჩქები და სად დარჩა მიწა სუფთა. ამის მიხედვით გავარკვევთ, საიდან ჯობს დაწყება.";
  if (cover==="brush") return "ჯერ გაარკვიე, რა ფართობზეა ბუჩქები და რამდენად ხშირია ამონაყარი. სასარგებლო იქნება ნაკვეთის საერთო ხედისა და ამონაყარის ფოტოც. მხოლოდ ფართობით ტექნიკას ვერ შევარჩევთ.";
  if (goal==="prepare") {
    const start = cover==="grass" ? "დათესვამდე ან დარგვამდე ბალახის მოცილებაც დაგეგმე. " : "";
    return start+(scope==="whole" ?
      "თუ მთელ ნაკვეთზე მუშაობას ბევრი დრო სჭირდება, გაიგე, რა დაგიჯდება ტრაქტორით მომსახურება. ტექნიკის ყიდვამდე შეადარე ხარჯები იმის მიხედვით, სეზონზე რამდენჯერ დაგჭირდება დამუშავება." :
      "გაზომე იმ ნაწილის სიგანე, სადაც მუშაობას აპირებ. ამით შევადარებთ, რამდენი გავლა დასჭირდება სხვადასხვა მოტობლოკს.");
  }
  if (cover==="grass") return grassAdvice(current);
  return "თუ მიწა თითქმის სუფთაა, ჯერ გადაწყვიტე, მხოლოდ მისი მოვლა გინდა თუ რამის დათესვას ან დარგვას აპირებ. მანამდე ტექნიკის შეძენას არ ვიჩქარებდი.";
}

export function PlotDialogue({context,ready,apply}:{
  context:PlotContext; ready:boolean; apply:(fields:Partial<Answers>)=>void;
}) {
  const [history,setHistory]=useState<Step[]>([context]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [number,setNumber]=useState("");
  const heading=useRef<HTMLHeadingElement>(null);
  const current=history[history.length-1];
  const topic=nextTopic(current);
  const rows=current.goal==="rows";
  const measure=rows ? !current.spacing ? "spacing" : !current.margin ? "margin" : null : null;
  const title=topic ? question(topic,current) : measure==="spacing" ? "რამდენი სანტიმეტრია რიგებს შორის ყველაზე ვიწრო ადგილას?" :
    measure==="margin" ? "რამდენ სანტიმეტრს დატოვებ თითო მხარეს?" : rows ? "სამუშაო ზოლი" : "საიდან დავიწყოთ";
  const selected=(["goal","scope","cover","density"] as const).map(k=>
    (k==="goal" && current.goal==="unsure" && current.cover) ||
    (k==="scope" && current.goal!=="prepare" && current.goal!=="mow") ||
    (k==="density" && current.cover!=="grass") ? null : options[k].find(([value])=>current[k]===value)?.[1]);
  const example=coverageExample(current);
  const undecided=current.cover==="grass" && current.goal==="unsure" && !topic;
  const choices=topic ? options[topic].filter(([value])=>!(topic==="scope" && current.goal==="mow" && value==="rows")) : [];
  const width = rows && !measure ? validatePlot({...initialPlot,spacing:current.spacing!,margin:current.margin!}).values?.width : null;
  const partial=current.goal==="prepare" && current.scope==="part" && (current.cover==="clear" || current.cover==="grass");
  function go(steps:Step[]) {
    setHistory(steps); setNumber(""); setNotice("");
    requestAnimationFrame(()=>heading.current?.focus());
  }
  function choose(patch:Step) {
    go([...history,{...current,...patch}]);
  }
  function answer(raw:string) {
    if (topic || undecided) {
      const patch=followUp(current,topic ?? "goal",raw);
      if (undecided && patch?.goal!=="mow" && patch?.goal!=="prepare") {
        return setNotice("შეგიძლია გვითხრა, თუ მოთიბვას, დათესვას ან დარგვას გადაწყვეტ.");
      }
      if (patch) choose(patch);
      else setNotice("„"+raw+"“ — ზუსტად ვერ გავიგეთ. აირჩიე ერთ-ერთი პასუხი ან ისევ გვითხარი.");
    } else if (measure) {
      const value=rowDistance(raw,measure);
      if (!value) return setNotice("„"+raw+"“ — მიუთითე მანძილი სანტიმეტრებში ან მეტრებში.");
      if (measure==="margin") {
        const {error}=validatePlot({...initialPlot,spacing:current.spacing!,margin:value});
        if (error) return setNotice(error);
      }
      choose({[measure]:value});
    }
  }
  const microphone=ready && <div className={css.voiceActions}>
    <VoiceSearch plot plotLabel="ხმით პასუხი" onBusy={setBusy} onText={answer}/>
  </div>;
  return <section aria-label="ნაკვეთის დაზუსტება" className={css.dialogue}>
    <div aria-live="polite">
      {current.goal && <p className={css.chosen}>{[current.area?.label,current.idleYears && current.idleYears+" წელია დაუმუშავებელია",...selected].filter(Boolean).join(" · ")}{current.spacing && " · "+current.spacing+" სმ"}</p>}
      <h2 ref={heading} tabIndex={-1}>{title}</h2>
      {topic==="goal" && current.cover && <p>მცენარეულობა გავითვალისწინეთ. თუ ჯერ არ გადაგიწყვეტია, აირჩიე „ჯერ არ ვიცი“.</p>}
      {topic==="goal" && !current.cover && <p>{current.idleYears ? "ამ ხნის შემდეგ მნიშვნელოვანია, რა დაგხვდა ნაკვეთზე. " : ""}თუ ჯერ არ იცი, შეგიძლია უბრალოდ აღწერო, რა იზრდება იქ.</p>}
      {topic==="density" && <p>თუ ყველგან ერთნაირი არ არის, აირჩიე „ადგილ-ადგილ ხშირია“.</p>}
      {example && <p className={css.formula}>{example}</p>}
    </div>
    {(topic || measure) && microphone}
    {topic && <div className={css.answers}>
      {choices.map(([value,label])=><button type="button" key={value} disabled={busy}
        onClick={()=>choose(value==="rows" ? {goal:"rows"} : {[topic]:value})}>{label}<Arrow/></button>)}
    </div>}
    {measure && <form className={css.voiceActions} onSubmit={e=>{e.preventDefault();answer(number);}}>
      <label className={css.field}><span><input inputMode="decimal" aria-label={title} disabled={busy} value={number}
        onChange={e=>setNumber(e.target.value)} maxLength={12} required/>სმ</span></label>
      <button type="submit" className={css.accept} disabled={busy}>შემდეგი</button>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {!topic && !measure && (rows ? <>
      <p className={css.formula}>{current.spacing} − 2 × {current.margin} = <strong>{width} სმ</strong></p>
      <p>ამ ზოლს ფრეზის სამუშაო სიგანეს შევადარებთ. მოტობლოკის სრული სიგანე ცალკე გადაამოწმე.</p>
    </> : <>
      <p>{advice(current)}</p>
      {undecided && microphone}
      {undecided && <div className={css.answers}>
        <button type="button" onClick={()=>choose({goal:"mow"})}>მხოლოდ მოთიბვა მინდა<Arrow/></button>
        <button type="button" onClick={()=>choose({goal:"prepare"})}>დათესვას ან დარგვას ვაპირებ<Arrow/></button>
      </div>}
      <nav className={css.links}>
        {current.cover==="grass" && current.goal==="mow" && current.scope==="part" && <Link href="/choose/grass">სათიბის შერჩევა</Link>}
        <Link href="/info/contact">მაღაზიასთან დაკავშირება</Link>
        <Link href="/choose">სხვა სამუშაო</Link>
      </nav>
    </>)}
    <div className={css.voiceActions}>
      {width && <button type="button" className={css.accept} onClick={()=>apply({plot:"rows",spacing:current.spacing,margin:current.margin})}>ფორმაში გადატანა</button>}
      {partial && <button type="button" className={css.accept} onClick={()=>apply({plot:"open"})}>ნაწილის ზომების მითითება</button>}
      {history.length>1 && <button type="button" disabled={busy} className={css.write} onClick={()=>go(history.slice(0,-1))}>უკან</button>}
      {!width && !partial && <button type="button" className={css.write} disabled={busy}
        onClick={()=>apply(rows ? {plot:"rows",...(current.spacing && {spacing:current.spacing})} : current.goal==="prepare" && current.scope ? {plot:"open"} : {})}>ხელით შევსება</button>}
    </div>
  </section>;
}
