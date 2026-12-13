"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import photo from "../../../public/agrotrade/regions/kakheti.webp";
import { VoiceSearch } from "@/components/VoiceSearch";
import type { understandPlot } from "./plot-dictation";
import type { Answers } from "./soil";
import css from "./soil.module.css";

export function PlotVoice({ ready, apply, draft, setDraft, preview }: {
  ready:boolean; apply:(fields:Partial<Answers>)=>void;
  draft:string|null; setDraft:(text:string|null)=>void; preview:ReturnType<typeof understandPlot>;
}) {
  const [busy,setBusy] = useState(false);
  const [writing,setWriting] = useState(false);
  const panel=useRef<HTMLElement>(null);
  const scrollAfterSpeech=useRef(false);
  const {guided}=preview;
  useLayoutEffect(()=>{
    if (!scrollAfterSpeech.current) return;
    scrollAfterSpeech.current=false;
    panel.current?.closest("#plot-guide")?.scrollIntoView({block:"start",behavior:"instant"});
  },[draft]);

  const editor=<label className={css.message}>
    <span className="sr-only">ნაკვეთის აღწერა</span>
    <textarea aria-label="ნაკვეთის აღწერა" value={draft??""} placeholder="მაგ. 9 ჰექტარი მაქვს, ორი წელია არ დამიმუშავებია…"
      maxLength={1600} rows={guided ? 2 : 3} autoFocus={writing} disabled={busy} onChange={e=>setDraft(e.target.value)}/>
  </label>;
  return <section ref={panel} aria-label="ნაკვეთის აღწერა" className={guided ? css.transcript : css.start}>
    {!guided && <Image src={photo} alt="" fill preload sizes="(max-width: 700px) 100vw, 68vw"/>}
    <div className={css.voice}>
      <h1 className={guided ? "sr-only" : undefined}>რა გჭირდება ნაკვეთზე?</h1>
      {!guided && draft===null && <p>მოგვიყევი, რა გაქვს გასაკეთებელი. ტექნიკას ერთად შევარჩევთ.</p>}
      {!guided && <div className={css.voiceActions}>
        {ready && <VoiceSearch plot onBusy={setBusy} onText={text=>{scrollAfterSpeech.current=true;setWriting(false);setDraft(text);}}/>}
        {!busy && draft===null && <button type="button" className={ready ? css.write : css.accept}
          onClick={()=>{setWriting(true);setDraft("");}}>ტექსტით აღწერა</button>}
      </div>}
      {draft!==null && <div className={css.review}>
        {guided && !writing ? <details><summary>ჩანაწერის ტექსტი</summary>{editor}</details> : editor}
        {!guided && <>
          <div role="status">
            {!!preview.labels.length && <p className={css.understood}>{preview.labels.join(" · ")}</p>}
            {draft.trim() && <p>{preview.note}</p>}
          </div>
          <div className={css.voiceActions}>
            {Object.keys(preview.fields).length>0 && <button type="button" disabled={busy} className={css.accept}
              onClick={()=>apply(preview.fields)}>ფორმაში გადატანა</button>}
            <button type="button" className={css.write} disabled={busy} onClick={()=>setDraft(null)}>დახურვა</button>
          </div>
        </>}
      </div>}
      {ready && !guided && !busy && <small>ჩანაწერს ტექსტად ElevenLabs გარდაქმნის. პირადი მონაცემები გამოტოვე.</small>}
    </div>
  </section>;
}
