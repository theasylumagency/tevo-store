"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PlotVoice } from "./PlotVoice";
import { pendingMeasure, measureError, plotLink, plotPath, readSelection } from "./plot-state";
import { DecisionFeedback } from "@/components/analytics/DecisionFeedback";
import type { ContactPresentation } from "@/lib/contact-presentation";
import { type PlotStep, type Example } from "./plot-offers";
import { PlotDialogue, PlotStarters } from "./PlotDialogue";
import { Arrow } from "./Brand";
import { workSummary, type ModelFacts, type Answers, type Input, type Soil, type Plot, guidePath, initialPlot, plotHref, selectPlot, soilTip, validatePlot } from "./soil";
import css from "./soil.module.css";

function RowDrawing({ rows, fraction }: { rows: boolean; fraction: number }) {
  const edge = 160 - 111*fraction;
  return <svg aria-hidden="true" className={css.drawing} viewBox="0 0 320 144" fill="none">
    {Array.from({length:15},(_,i)=><path key={i} d={`M${20+i*20} 7v131`} stroke="#ecf7ed" strokeOpacity=".19" strokeDasharray="2 4"/>)}
    <rect x={edge} y="7" width={320-edge*2} height="130" fill="#b2dc9c" fillOpacity=".16"/>
    {rows && [49,271].map(x=><g key={x}>
      <path d={`M${x} 0v145`} stroke="#b4dfb9" opacity=".6"/>
      {[22,72,122].map(y=><g key={y} transform={`translate(${x} ${y})`} stroke="#b4dfb9" fill="#104e39">
        <path d="M0 0q-18 1-20-12Q-2-13 0 0Zm0 0q18-1 20-12Q2-13 0 0Zm0 0q-14 1-16 11Q-2 12 0 0Zm0 0q14 1 16 11Q2 12 0 0Z"/>
        <circle r="3" fill="#b4dfb9"/>
      </g>)}
    </g>)}
    {!rows && [0,1,2,3,4].map(i=><path key={i} d={`M${60+i*50} 15v114`} stroke="#b4dfb9" strokeDasharray="5 5"/>)}
    <path d={`M${edge} 7v130M${320-edge} 7v130M${edge} 72H${320-edge}`} stroke="#ffdf28" strokeWidth="2"/>
    {fraction>0.1 && <path d={`M${edge+8} 66l-8 6 8 6M${312-edge} 66l8 6-8 6`} stroke="#ffdf28" strokeWidth="2"/>}
  </svg>;
}

export function PlotForm({ initial, models, voiceReady, examples, expanded, guide, contact }: {
  initial: Answers; models: ModelFacts[]; voiceReady: boolean; examples:Example[]; expanded:boolean; guide:boolean; contact:ContactPresentation;
}) {
  const [data,setData] = useState(initial);
  const [direct,setDirect] = useState(!!initial.width);
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const manual = useRef<HTMLDetailsElement>(null);
  const [selection,setSelection]=useState<PlotStep|null>(null);
  const [back,setBack]=useState(false);
  const [generation,setGeneration]=useState(0);
  useEffect(()=>{
    if (!guide) return;
    function restore() {
      if (location.pathname!==plotPath) return;
      setSelection(readSelection(location.hash));
      setBack(window.history.state?.plotStep===true);
      setGeneration(n=>n+1);
    }
    restore();
    window.addEventListener("popstate",restore);
    window.addEventListener("hashchange",restore);
    return ()=>{ window.removeEventListener("popstate",restore);window.removeEventListener("hashchange",restore); };
  },[guide]);
  function show(step:PlotStep|null) {
    const href=step ? plotLink(step) : plotPath;
    if (location.pathname+location.hash!==href) {
      window.history.pushState({plotStep:true},"",href);
      setBack(true);
    }
    setSelection(step);
    if (!step) setGeneration(n=>n+1);
    requestAnimationFrame(()=>{
      const el=document.getElementById("plot-guide");
      if(el) el.scrollIntoView({block:"start",behavior:"instant"});
    });
  }
  function apply(next:Answers) {
    if (selection) show(null);
    if (manual.current) manual.current.open=true;
    setData(next);setDirect(next.plot==="rows" && !!next.width);
    requestAnimationFrame(()=>{
      form.current?.focus({preventScroll:true});
      form.current?.scrollIntoView({block:"nearest",behavior:"instant"});
    });
  }
  const {values,error} = validatePlot(data);
  const matches = selectPlot(models,data);
  const rows = data.plot === "rows";
  const spacing = Number(data.spacing.replace(",","."));
  const ratio = !rows ? 1.15 : spacing && values?.width ? values.width / spacing : 0.64;
  const input = (key: Input, label: string, unit: string, placeholder: string) =>
    <label className={css.field}>{label}
      <span><input name={key} inputMode="decimal" value={data[key]} maxLength={12} placeholder={"მაგ. " + placeholder}
        onChange={e=>setData({...data,[key]:e.target.value})} aria-label={label + " (" + unit + ")"}/>{unit}</span>
    </label>;
  return <div className={css.workspace} id="plot-guide" data-guided={selection ? true : undefined}>
    {guide && <PlotVoice key={generation} ready={voiceReady} active={!!selection} submit={show}/>}
    {selection && <PlotDialogue key={plotLink(selection)} current={selection} ready={voiceReady} examples={examples} contact={contact}
      reset={()=>show(null)} apply={apply} change={show} back={back?()=>window.history.back():undefined}/>}
    <details ref={manual} open={expanded || !guide} className={css.calculator} hidden={!!selection}>
      <summary>მოტობლოკის შერჩევა ზომებით</summary>
      <div className={css.picker}>
    <div className={css.fieldNote}>
      <RowDrawing rows={rows} fraction={ratio}/>
      <div><h2>{rows ? "გაზომე ყველაზე ვიწრო ადგილი" : "რამდენი გავლა დაგჭირდება?"}</h2>
        <p>{rows ? "რიგებს შორის მანძილს ორივე მხარეს დასატოვებელ ადგილს გამოვაკლებთ."
          : "მიუთითე ნაკვეთის სიგანე მეტრებში, სამუშაო მიმართულების განივად. მოდელებს გავლების რაოდენობითაც შეადარებ."}</p>
        <p>{rows ? "ვადარებთ ფრეზის სამუშაო სიგანეს. მოტობლოკის სრული სიგანე ცალკე გადაამოწმე."
          : "სია მოიცავს მხოლოდ იმ მოდელებს, რომელთა სამუშაო სიგანეც ნაკვეთის სიგანეს არ აღემატება."}</p>
      </div>
    </div>
    <form ref={form} tabIndex={-1} aria-label="შერჩევის პირობები" action={guidePath+"#task-products"} method="get" className={css.form} onSubmit={event=>{
      event.preventDefault();
      if (matches) router.push(plotHref(data));
    }}>
      {workSummary(data) && <p className={css.summary}>{workSummary(data)}</p>}
      <fieldset><legend>სად იმუშავებ?</legend><div className={css.choices}>
        {([["rows","რიგებს შორის"],["open","ღია ნაკვეთზე"]] as const).map(([key,label])=>
          <label key={key}><input type="radio" name="plot" value={key} checked={data.plot===key}
            onChange={e=>{setDirect(false);setData({...data,plot:e.target.value as Plot,width:"",spacing:"",margin:"",span:""});}}/>{label}</label>)}
      </div></fieldset>
      <fieldset>
        <legend>{rows ? "რა სიგანის ზოლი დაგრჩება?" : "რა ზომისაა ნაკვეთი?"}</legend>
        <div className={css.measures}>
          {rows && !direct ? <>
            {input("spacing","რიგებს შორის მანძილი","სმ","90")}
            {input("margin","თითო მხარეს ვტოვებ","სმ","10")}
          </> : <>
            {!rows && input("span","ნაკვეთის სიგანე","მ","18")}
            {input("width",rows ? "სამუშაო სიგანე მაქსიმუმ" : "სამუშაო სიგანე მინიმუმ","სმ",rows ? "70" : "100")}
          </>}
        </div>
        {rows && !direct && <output className={css.formula} aria-live="polite">{values?.width ?
          <>{data.spacing} − 2 × {data.margin} = <strong>{values.width} სმ</strong> სამუშაო ზოლი</>
          : "მაგალითად, 90 − 2 × 10 = 70 სმ სამუშაო ზოლი."}</output>}
        {rows && <button type="button" className={css.switch} onClick={()=>{
          setDirect(!direct);setData({...data,width:"",spacing:"",margin:""});
        }}>{direct ? "რიგებს შორის მანძილით გამოთვლა" : "სამუშაო სიგანე უკვე ვიცი"}</button>}
      </fieldset>
      <fieldset><legend>როგორია მიწა?</legend><div className={css.choices}>
        {([["worked","დამუშავებული"],["first","პირველად ვამუშავებ"],["unknown","არ ვიცი"]] as const).map(([key,label])=>
          <label key={key}><input type="radio" name="soil" value={key} checked={data.soil===key}
            onChange={e=>setData({...data,soil:e.target.value as Soil})}/>{label}</label>)}
      </div><p aria-live="polite">{soilTip[data.soil]}</p></fieldset>
      <fieldset>
        <legend>სიღრმე და ბიუჯეტი</legend>
        <div className={css.measures}>
          {input("depth","სიღრმე მინიმუმ","სმ","20")}
          {input("minBudget","ფასი მინიმუმ","₾","600")}
          {input("budget","ფასი მაქსიმუმ","₾","1500")}
        </div>
        <p>შეავსე მხოლოდ ის ველები, რომელთა პასუხიც იცი.</p>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className={css.apply}>
        <button disabled={!matches} type="submit"><span aria-live="polite">{matches?.length ? "მაჩვენე " + matches.length + " მოდელი" : "შედეგების ნახვა"}</span><Arrow/></button>
        <button type="button" onClick={()=>{ setDirect(false);setData(initialPlot); if (window.location.search) router.replace(guidePath+"#plot-guide"); }}>გასუფთავება</button>
      </div>
      {matches?.length===0 && <p role="status">ამ პირობებით მოდელი ვერ მოიძებნა. შედეგებში ნახავ, რა შეგიძლია შეცვალო.</p>}
    </form>
      </div>
    </details>
    {guide && !selection && !expanded && <PlotStarters choose={show}/>}
    {selection && !pendingMeasure(selection) && !measureError(selection) && <DecisionFeedback key={"feedback-"+plotLink(selection)} area="task" question="ეს შერჩევა დაგეხმარა?"/>}
  </div>;
}
