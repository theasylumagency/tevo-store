"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Arrow } from "./Brand";
import { type ModelFacts, type Answers, type Measure, type Soil, type Plot, initialPlot, selectPlot, soilTip } from "./soil";
import css from "./soil.module.css";

function RowDrawing({ rows }: { rows: boolean }) {
  // Plan view of the two edges, the working strip and its dimension line.
  const edge = rows ? 95 : 32;
  return <svg aria-hidden="true" className={css.drawing} viewBox="0 0 320 145" fill="none">
    {Array.from({length:15},(_,i)=><path key={i} d={`M${20+i*20} 7v131`} stroke="#ecf7ed" strokeOpacity=".19" strokeDasharray="2 4"/>)}
    <rect x={edge} y="7" width={320-edge*2} height="130" fill="#b2dc9c" fillOpacity=".14"/>
    {rows && [49,271].map(x=><g key={x}>
      <path d={`M${x} 0v145`} stroke="#b4dfb9" opacity=".6"/>
      {[22,72,122].map(y=><g key={y} transform={`translate(${x} ${y})`} stroke="#b4dfb9" fill="#104e39">
        <path d="M0 0q-18 1-20-12Q-2-13 0 0Zm0 0q18-1 20-12Q2-13 0 0Zm0 0q-14 1-16 11Q-2 12 0 0Zm0 0q14 1 16 11Q2 12 0 0Z"/>
        <circle r="3" fill="#b4dfb9"/>
      </g>)}
    </g>)}
    <path d={`M${edge} 7v130M${320-edge} 7v130M${edge} 72H${320-edge}m-8-6 8 6-8 6M${edge+8} 66l-8 6 8 6`} stroke="#ffdf28" strokeWidth="2"/>
  </svg>;
}

export function PlotForm({ initial, models }: { initial: Answers; models: ModelFacts[] }) {
  const [data,setData] = useState(initial);
  const router = useRouter();
  const matches = selectPlot(models,data);
  const rows = data.plot === "rows";
  const input = (key: Measure, label: string, unit: string, placeholder: string) =>
    <label className={css.field}>{label}
      <span><input name={key} inputMode="decimal" value={data[key]} maxLength={11} placeholder={"მაგ. " + placeholder}
        onChange={e=>setData({...data,[key]:e.target.value})} aria-label={label + " (" + unit + ")"}/>{unit}</span>
    </label>;
  return <div className={css.picker} id="plot-guide">
    <div className={css.fieldNote}>
      <h1>როგორ შევარჩიოთ მოტობლოკი?</h1>
      <RowDrawing rows={rows}/>
      <div><h2>{rows ? "გაზომე თავისუფალი ზოლი" : "რა სიგანის ზოლს დაამუშავებ?"}</h2>
        <p>{rows
          ? "მაგალითად, თუ რიგებს შორის 90 სმ გაქვს და ორივე მხარეს 10-10 სმ ტოვებ, მაქსიმუმ 70 სმ მიუთითე."
          : "თუ ერთი გავლით მინიმუმ 100 სმ სიგანის ზოლის დამუშავება გინდა, სიგანეში 100 ჩაწერე."}</p>
        <p>სამუშაო სიგანე ფრეზის კვალს აღნიშნავს. მოტობლოკის სრული სიგანე ცალკე გადაამოწმე.</p>
      </div>
    </div>
    <form action="/choose/soil#task-products" method="get" className={css.form} onSubmit={event=>{
      event.preventDefault();
      if (matches) {
        const params = new URLSearchParams();
        for (const [key,value] of Object.entries(data)) if (value.trim()) params.set(key,value.trim());
        router.push("/choose/soil?" + params.toString() + "#task-products");
      }
    }}>
      <fieldset><legend>სად იმუშავებ?</legend><div className={css.choices}>
        {([["rows","რიგებს შორის"],["open","ღია ნაკვეთზე"]] as const).map(([key,label])=>
          <label key={key}><input type="radio" name="plot" value={key} checked={data.plot===key}
            onChange={e=>setData({...data,plot:e.target.value as Plot,width:""})}/>{label}</label>)}
      </div></fieldset>
      <fieldset><legend>როგორია მიწა?</legend><div className={css.choices}>
        {([["worked","დამუშავებული"],["first","პირველად ვამუშავებ"],["unknown","არ ვიცი"]] as const).map(([key,label])=>
          <label key={key}><input type="radio" name="soil" value={key} checked={data.soil===key}
            onChange={e=>setData({...data,soil:e.target.value as Soil})}/>{label}</label>)}
      </div><p aria-live="polite">{soilTip[data.soil]}</p></fieldset>
      <fieldset>
        <legend>რა პირობები გაქვს?</legend>
        <p>შეავსე მხოლოდ ის ველები, რომელთა პასუხიც იცი.</p>
        <div className={css.measures}>
          {input("width",rows ? "სიგანე მაქსიმუმ" : "სიგანე მინიმუმ","სმ",rows ? "70" : "100")}
          {input("depth","სიღრმე მინიმუმ","სმ","20")}
          {input("budget","ფასი მაქსიმუმ","₾","1500")}
        </div>
      </fieldset>
      <div className={css.apply}>
        <button disabled={!matches} type="submit"><span aria-live="polite">{matches?.length ? "მაჩვენე " + matches.length + " მოდელი" : "შედეგების ნახვა"}</span><Arrow/></button>
        <button type="button" onClick={()=>{ setData(initialPlot); if (window.location.search) router.replace("/choose/soil#plot-guide"); }}>გასუფთავება</button>
      </div>
      {!matches && <p role="alert">ჩაწერე დადებითი რიცხვი, მაქსიმუმ ორი ციფრით მძიმის შემდეგ.</p>}
      {matches?.length===0 && <p role="status">ამ პირობებით მოდელი ვერ მოიძებნა. ნახე, რომელი პირობის შეცვლა შეგიძლია.</p>}
    </form>
  </div>;
}
