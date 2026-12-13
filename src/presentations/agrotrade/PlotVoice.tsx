"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { VoiceSearch } from "@/components/VoiceSearch";
import type { understandPlot } from "./plot-dictation";
import type { Answers } from "./soil";
import css from "./soil.module.css";

export function PlotVoice({ ready, apply, draft, setDraft, preview }: {
  ready:boolean; apply:(fields:Partial<Answers>)=>void;
  draft:string|null; setDraft:(text:string|null)=>void; preview:ReturnType<typeof understandPlot>;
}) {
  const [busy,setBusy] = useState(false);
  const [applied,setApplied] = useState(false);
  const summary=useRef<HTMLDivElement>(null);
  const scrollAfterSpeech=useRef(false);
  function transcribed(text:string) {
    scrollAfterSpeech.current=true;
    setDraft(text);
    setApplied(false);
  }
  useLayoutEffect(()=>{
    if (!scrollAfterSpeech.current) return;
    scrollAfterSpeech.current=false;
    const node=summary.current;
    const guide=node?.closest("#plot-guide");
    const question=guide?.querySelector("h2");
    if (!node || !guide || !question) return;
    // On wide screens the question starts above the transcript summary.
    // In one column keep the summary just above the question and its mic.
    if (question.getBoundingClientRect().top < node.getBoundingClientRect().top) {
      guide.scrollIntoView({block:"nearest",behavior:"instant"});
    } else {
      node.scrollIntoView({block:"start",behavior:"instant"});
    }
  },[draft]);
  return <section aria-label="ნაკვეთის აღწერა" className={css.voice}>
    <div className={css.voiceActions}>
      {ready && !preview.guided && <VoiceSearch plot onBusy={setBusy} onText={transcribed}/>}
      {!busy && draft===null && <button type="button" className={css.write}
        onClick={()=>{setDraft("");setApplied(false);}}>ტექსტით აღწერა</button>}
    </div>
    {!busy && draft===null && <p role="status">{applied ? "მონაცემები გადავიტანეთ. გადაამოწმე და ნახე მოდელები." :
      "მოგვიყევი, როგორი ნაკვეთი გაქვს და რას აპირებ. თუ ჯერ არ იცი, რა ტექნიკა გჭირდება, ერთად დავაზუსტოთ."}</p>}
    {ready && !busy && <small>ჩანაწერს ტექსტად გადასატანად ElevenLabs-ს ვუგზავნით. პირადი მონაცემები გამოტოვე.</small>}
    {draft!==null && <div className={css.review}>
      <label>ნაკვეთის აღწერა
        <textarea aria-label="ნაკვეთის აღწერა" value={draft} maxLength={1600} rows={4}
          disabled={busy} onChange={e=>setDraft(e.target.value)}/>
      </label>
      <div role="status" ref={preview.guided ? summary : null}>
        {!!preview.labels.length && <p className={css.understood}>{preview.labels.join(" · ")}</p>}
        {draft.trim() && !preview.guided && <p>{preview.note}</p>}
      </div>
      <div className={css.voiceActions}>
        {!preview.guided && <button type="button" disabled={!Object.keys(preview.fields).length || busy} className={css.accept}
          onClick={()=>{apply(preview.fields);setDraft(null);setApplied(true);}}>ფორმაში გადატანა</button>}
        <button type="button" className={css.write} disabled={busy} onClick={()=>setDraft(null)}>დახურვა</button>
      </div>
    </div>}
  </section>;
}
