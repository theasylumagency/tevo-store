"use client";

import { useState } from "react";
import { VoiceSearch } from "@/components/VoiceSearch";
import { understandPlot } from "./plot-dictation";
import type { Answers } from "./soil";
import css from "./soil.module.css";

export function PlotVoice({ ready, apply }: { ready:boolean; apply:(fields:Partial<Answers>)=>void }) {
  const [busy,setBusy] = useState(false);
  const [draft,setDraft] = useState<string|null>(null);
  const [applied,setApplied] = useState(false);
  const preview = understandPlot(draft??"");
  return <section aria-label="ნაკვეთის აღწერა" className={css.voice}>
    <div className={css.voiceActions}>
      {ready && <VoiceSearch plot onBusy={setBusy} onText={text=>{setDraft(text);setApplied(false);}}/>}
      {!busy && draft===null && <button type="button" className={css.write}
        onClick={()=>{setDraft("");setApplied(false);}}>ტექსტით აღწერა</button>}
    </div>
    {!busy && draft===null && <p role="status">{applied ? "მონაცემები გადავიტანეთ. გადაამოწმე და ნახე მოდელები." :
      "მაგალითად, „რიგებს შორის 90 სანტიმეტრია, თითო მხარეს 10 სანტიმეტრს ვტოვებ. 1500 ლარამდე მაქვს.“"}</p>}
    {ready && !busy && <small>ჩანაწერს ტექსტად გადასატანად ElevenLabs-ს ვუგზავნით. პირადი მონაცემები გამოტოვე.</small>}
    {draft!==null && <div className={css.review}>
      <label>ნაკვეთის აღწერა
        <textarea aria-label="ნაკვეთის აღწერა" value={draft} maxLength={1600} rows={4}
          disabled={busy} onChange={e=>setDraft(e.target.value)}/>
      </label>
      <div role="status">
        {!!preview.labels.length && <p className={css.understood}>{preview.labels.join(" · ")}</p>}
        {draft.trim() && <p>{preview.note}</p>}
      </div>
      <div className={css.voiceActions}>
        <button type="button" disabled={!preview.labels.length || busy} className={css.accept}
          onClick={()=>{apply(preview.fields);setDraft(null);setApplied(true);}}>ფორმაში გადატანა</button>
        <button type="button" className={css.write} disabled={busy} onClick={()=>setDraft(null)}>დახურვა</button>
      </div>
    </div>}
  </section>;
}
