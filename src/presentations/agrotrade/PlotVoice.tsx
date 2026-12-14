"use client";

import { useState } from "react";
import Image from "next/image";
import photo from "../../../public/agrotrade/field-guide.webp";
import { VoiceSearch } from "@/components/VoiceSearch";
import { applyMeaning } from "./plot-meaning";
import {usePlotMeaning} from "./usePlotMeaning";
import { measureError, describePlot } from "./plot-state";
import type { PlotStep } from "./plot-offers";
import css from "./soil.module.css";

export function PlotVoice({ready,active,submit}:{
  ready:boolean; active:boolean; submit:(step:PlotStep)=>void;
}) {
  const [recording,setBusy]=useState(false);
  const {thinking,interpret}=usePlotMeaning(active?"edit":"start");
  const busy=recording || thinking;
  const [draft,setDraft]=useState("");
  const [writing,setWriting]=useState(false);
  const [error,setError]=useState("");
  function send(text:string,voice=false) {
    if(!text.trim()) return;
    const result=describePlot(text);
    setDraft(text);
    setError("");
    interpret(text,voice,undefined,facts=>{
      const step=applyMeaning(text,result.step,facts);
      const problem=result.error || measureError(step);
      if(problem) { setError(problem);setWriting(true);return; }
      setWriting(false);submit(step);
    });
  }
  const editor=<form className={css.review} onSubmit={e=>{e.preventDefault();send(draft);}}>
    <label className={css.message}>
      <span className="sr-only">ნაკვეთის აღწერა</span>
      <textarea aria-label="ნაკვეთის აღწერა" value={draft} placeholder="მაგ. 5 სოტკა მაქვს, ბოსტნის გაკეთება მინდა…"
        maxLength={1600} rows={3} autoFocus={writing} disabled={busy} onChange={e=>{setDraft(e.target.value);setError("");}}/>
    </label>
    {thinking && <p role="status">ვაზუსტებთ პირობებს…</p>}
    {error && <p role="alert">{error}</p>}
    <div className={css.voiceActions}>
      <button type="submit" className={css.accept} disabled={busy || !draft.trim()}>შერჩევა</button>
      {!active && !busy && <button type="button" className={css.write} onClick={()=>{setWriting(false);setDraft("");setError("");}}>დახურვა</button>}
    </div>
  </form>;
  const heading=<h1 className={active?"sr-only":undefined}>რა გჭირდება ნაკვეთზე?</h1>;
  if(active) return <section className={css.transcript}>{heading}
    {draft && <details key={draft && !writing ? "review" : "edit"}><summary>აღწერის შესწორება</summary>{editor}</details>}
  </section>;
  return <section aria-label="ნაკვეთის აღწერა" className={css.start}>
    <Image src={photo} alt="" fill preload sizes="(max-width: 700px) 100vw, 68vw"/>
    <div className={css.voice}>
      {heading}
      {thinking && !writing && ready ? <p role="status">ვაზუსტებთ პირობებს…</p> : writing || !ready ? editor : <>
        <p>მოგვიყევი, რა გაქვს გასაკეთებელი. ტექნიკას ერთად შევარჩევთ.</p>
        <div className={css.voiceActions}>
          <VoiceSearch plot onBusy={setBusy} onText={text=>send(text,true)}/>
          {!busy && <button type="button" className={css.write} onClick={()=>setWriting(true)}>ტექსტით აღწერა</button>}
        </div>
        <small>ხმას ტექსტად გარდავქმნით. პირობების ამოცნობაში AI გვეხმარება. პირადი მონაცემები გამოტოვე.</small>
      </>}
    </div>
  </section>;
}
