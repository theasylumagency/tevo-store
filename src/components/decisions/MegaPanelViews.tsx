"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogSearchIndex } from "@/lib/catalog/search";
import { DECISION_TASKS, getDecisionTask } from "@/lib/decisions/tasks";
import { equipmentOptions, readBudget, workGroups, type EquipmentResult, type WorkNeed } from "@/lib/decisions/mega-panel";
import { CategoryIcon, ChevronIcon } from "@/components/StoreIcons";
import { reportDecisionEvent } from "@/lib/analytics/client";
import ui from "@/components/storefront/foundation.module.css";
import css from "./mega-panel.module.css";

type Close = () => void;
export function WorkView({ index, initialTask, close, openEquipment }: {
  index: CatalogSearchIndex; initialTask?: string; close: Close; openEquipment: () => void;
}) {
  const tasks = DECISION_TASKS.filter(t => workGroups(t, index, "all", null).length > 0);
  const [taskId, setTaskId] = useState(initialTask && tasks.some(t => t.id === initialTask) ? initialTask : "");
  const [need, setNeed] = useState<WorkNeed>("all");
  const [rawBudget, setBudget] = useState("");
  const contentRef=useRef<HTMLDivElement>(null);
  const task = getDecisionTask(taskId);
  const budget = readBudget(rawBudget);
  const roles = task ? workGroups(task, index, need, budget ?? null) : [];
  function selectTask(id: string) {
    setTaskId(id); setNeed("all"); setBudget("");
    const selected = getDecisionTask(id);
    if (selected) void reportDecisionEvent(selected.event);
    if(window.matchMedia("(max-width:1023px)").matches) requestAnimationFrame(()=>contentRef.current?.focus({preventScroll:false}));
  }
  return <div className={css.work} data-testid="mega-work">
    <nav className={css.rail} aria-label="სამუშაოები">
      <p className={css.railTitle}>რა სამუშაო გაქვს?</p>
      {tasks.map(t => <button key={t.id} type="button" data-task-id={t.id} aria-pressed={taskId === t.id} className={css.railButton} onClick={() => selectTask(t.id)}>
        <CategoryIcon category={t.icon} size={23}/><span>{t.title}</span><ChevronIcon size={15}/>
      </button>)}
      {!tasks.length && <p className="p-3 text-sm text-ink-2">შესაბამისი კატალოგური ჯგუფები ჯერ არ ჩანს.</p>}
    </nav>
    <div className={css.content} ref={contentRef} tabIndex={-1}>
      {task ? <>
        <header className={css.heading}><h3>{task.title}</h3><p>{task.intro}</p></header>
        <fieldset className={css.fieldset}><legend>რა გჭირდება ამ სამუშაოსთვის?</legend>
          <div className={css.chips}>
            {([["all","ყველა ვარიანტი"],["machine","ტექნიკას ვეძებ"],["existing","ტექნიკა უკვე მაქვს"]] as const).filter(([v])=>task.id !== "parts" || v !== "machine").map(([v,label])=>
              <button key={v} type="button" aria-pressed={need === v} className={css.chip} onClick={() => setNeed(v)}>{label}</button>)}
          </div>
          {need === "existing" && <p className="text-sm text-ink-2">მოდელის მიხედვით თავსებადობის სანახავად გადადი <button type="button" className="font-semibold text-accent underline" onClick={openEquipment}>ჩემს ტექნიკაში</button>.</p>}
        </fieldset>
        <label className={css.fieldset}><span className="font-medium">ერთ პროდუქტზე მაქსიმალური ფასი (₾) — სურვილისამებრ</span>
          <input className={css.input} value={rawBudget} inputMode="decimal" maxLength={12} onChange={e=>setBudget(e.target.value)} aria-invalid={budget === undefined} placeholder="ბიუჯეტი არ მაქვს განსაზღვრული" data-testid="work-budget"/>
          {budget === undefined ? <span role="alert" className="text-sm text-warn">ჩაწერე სწორი თანხა.</span> : budget !== null && <span className="text-sm text-ink-2">დათვლილია მხოლოდ ცნობილი ფასით; ეს არ არის სრული სამუშაოს ან მიწოდების ღირებულება.</span>}
        </label>
        {budget !== undefined && <section className={css.roles} aria-label="სამუშაოს მიხედვით პროდუქტების ჯგუფები">
          <h4>რა შეგიძლია განიხილო</h4>
          {roles.map(role => <div className={css.role} key={role.role}>
            <h5>{role.label}</h5>
            {role.role !== "machine" && <p>შესაბამისობა კონკრეტულ ტექნიკასთან უნდა გადაამოწმო; ყველა ნივთი აუცილებელი არ არის.</p>}
            {role.groups.map(g => <div className={css.groupRow} key={g.id}>
              <Link href={g.href} onNavigate={close} className={css.groupLink}><span>{g.label}</span><span>{g.count} პროდუქტი</span><ChevronIcon size={16}/></Link>
              {budget !== null && g.unknown > 0 && <p className={css.unknown}>ფასი დასაზუსტებელია კიდევ {g.unknown} პროდუქტზე.</p>}
            </div>)}
          </div>)}
          {!roles.length && <p className={ui.notice}>ამ არჩევანისთვის კატალოგში ცალკე ჯგუფი არ გვაქვს. თუ ტექნიკა უკვე გაქვს, მოდელის მიხედვით შეამოწმე არსებული კავშირები ან დაუკავშირდი მაღაზიას.</p>}
        </section>}
        {need !== "machine" && <button type="button" className={ui.secondaryAction} onClick={openEquipment}>ნაწილები ჩემი ზუსტი მოდელისთვის</button>}
        <details className={css.details}><summary>არჩევამდე რა გადავამოწმო?</summary><div className="mt-3 space-y-3">
          {task.questions.map(q => <div key={q.title}><p className="font-medium">{q.title}</p><p className="text-sm text-ink-2">{q.detail}</p></div>)}
          <p className={ui.notice}>{task.caution}</p>
        </div></details>
        <p className="text-xs text-ink-2">ჯგუფები სამუშაოსთან დაკავშირებული კატალოგის მიმართულებებია, არა კონკრეტული მოდელის რეკომენდაცია.</p>
      </> : <div className={css.empty}><h3>აირჩიე სამუშაო</h3><p>ერთ სივრცეში ნახავ ძირითად ტექნიკას და შესაძლო დამატებით აღჭურვილობას. კითხვების გამოტოვებაც შეგიძლია.</p></div>}
    </div>
  </div>;
}

const headings = [
  { evidence: "fits", title: "ამ მოდელზე მითითებული თავსებადობა", text: "კატალოგში ნაწილისთვის უშუალოდ ეს მოდელია მითითებული. შეკვეთამდე გადაამოწმე შეერთება და ზუსტი მოდიფიკაცია." },
  { evidence: "same_size", title: "ზომით ემთხვევა — გადაამოწმე", text: "ზომის კავშირი მითითებულია, მაგრამ სრული თავსებადობა დადასტურებული არ არის." },
  { evidence: "related", title: "კატალოგში დაკავშირებული ნაწილები", text: "მითითებულია როგორც ნაწილი, დანადგარი ან სახარჯი მასალა; თავსებადობა ჯერ დასაზუსტებელია." },
] as const;
type EquipmentState = { id: string; result: EquipmentResult | null; error: "missing" | "failed" | null };
function readSaved(key: string): string[] {
  try { const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(value) ? [...new Set(value.filter((id): id is string=>typeof id === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(id)))].slice(0,10) : []; }
  catch { return []; }
}
export function EquipmentView({ index, storeId, close, initialBrand }: { index: CatalogSearchIndex; storeId: string; close: Close; initialBrand?:string }) {
  const options = useMemo(()=>equipmentOptions(index),[index]);
  const brands = useMemo(()=>[...new Map(options.map(p=>[p.brandId!,p.brandName ?? p.brandId!])).entries()].sort((a,b)=>a[1].localeCompare(b[1],"ka")),[options]);
  const key = "store:equipment:" + storeId;
  const [saved, setSaved] = useState<string[]>(()=>readSaved(key));
  const [brand, setBrand] = useState(initialBrand && brands.some(([id])=>id===initialBrand)?initialBrand:"");
  const [id, setId] = useState("");
  const [state, setState] = useState<EquipmentState | null>(null);
  const [retry, setRetry] = useState(0);
  const [message,setMessage] = useState("");
  const models = options.filter(p=>!brand || p.brandId === brand);
  const current = state?.id === id ? state : null;
  useEffect(()=>{
    if (!id) return;
    const ctrl = new AbortController();
    let active=true;
    const timeout=window.setTimeout(()=>{if(active){active=false;ctrl.abort();setState({id,result:null,error:"failed"});}},12000);
    fetch("/api/storefront/equipment?" + new URLSearchParams({id}), {signal:ctrl.signal, cache:"no-store"}).then(async res=>{
      if(res.status===404) return {id,result:null,error:"missing"} as const;
      if(!res.ok) throw Error("equipment lookup failed");
      return {id,result:await res.json() as EquipmentResult,error:null};
    }).then(result=>{if(active){setState(result);if(result.result)void reportDecisionEvent(result.result.candidates.length ? "equipment_matches" : "equipment_no_matches");}}).catch(()=>{if(active)setState({id,result:null,error:"failed"});}).finally(()=>window.clearTimeout(timeout));
    return ()=>{active=false;ctrl.abort();window.clearTimeout(timeout);};
  },[id,retry]);
  function select(modelId:string) {
    const option=options.find(p=>p.id===modelId);
    if(option)setBrand(option.brandId ?? "");
    if(modelId!==id){setState(null);setId(modelId);}setMessage("");
  }
  function persist(next:string[]) {
    try {localStorage.setItem(key,JSON.stringify(next));setSaved(next);setMessage("ცვლილება შენახულია ამ ბრაუზერში.");}
    catch{setMessage("ბრაუზერში შენახვა ვერ მოხერხდა.");}
  }
  return <div className={css.equipment} data-testid="mega-equipment">
    <div className={css.equipmentControls}>
      <header className={css.heading}><h3>რა ტექნიკა გაქვს?</h3><p>აირჩიე კატალოგში არსებული ზუსტი მოდელი. თავსებადობის ინფორმაცია მიმდინარე კატალოგიდან მოწმდება.</p></header>
      {saved.length>0 && <div className={css.fieldset}><h4 className="font-semibold">შენახული ტექნიკა</h4>
        {saved.map(value=><div className="flex items-center gap-2" key={value}><button type="button" className={css.savedButton} aria-pressed={id===value} onClick={()=>select(value)}>{options.find(p=>p.id===value)?.name ?? "მოდელი მიმდინარე სიაში აღარ ჩანს"}</button>
          <button type="button" className={css.remove} aria-label={"ამოღება: " + (options.find(p=>p.id===value)?.name ?? "მოდელი")} onClick={()=>persist(readSaved(key).filter(v=>v!==value))}>ამოღება</button></div>)}
      </div>}
      <label className={css.fieldset}><span className="font-medium">1. ბრენდი</span>
        <select className={css.input} value={brand} data-testid="equipment-brand" onChange={e=>{setBrand(e.target.value);setId("");setState(null);}}>
          <option value="">ყველა ბრენდი</option>{brands.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className={css.fieldset}><span className="font-medium">2. მოდელი</span>
        <select className={css.input} value={models.some(p=>p.id===id)?id:""} data-testid="equipment-model" onChange={e=>select(e.target.value)}>
          <option value="">აირჩიე ზუსტი მოდელი</option>
          {models.map(p=><option key={p.id} value={p.id}>{p.name}{p.model && !p.name.includes(p.model) ? " · " + p.model : ""}</option>)}
        </select>
      </label>
      {message && <p role="status" className="text-sm">{message}</p>}
      <p className="text-sm text-ink-2">თუ შენი მოდელი სიაში არ არის, დაუკავშირდი მაღაზიას ზუსტი მოდელისა და ნაწილის კოდით.</p>
      <Link href="/info/contact" onNavigate={close} className={ui.quietAction}>მოდელის დაზუსტება</Link>
    </div>
    <div className={css.content} aria-live="polite">
      {!id ? <div className={css.empty}><h3>ნაწილები შენი ტექნიკისთვის</h3><p>მოდელის არჩევის შემდეგ გამოვყოფთ კატალოგში პირდაპირ მითითებულ თავსებადობას, ზომის დამთხვევას და სხვა კავშირებს.</p></div>
      : !current ? <p role="status" className={ui.notice}>მონაცემები მოწმდება…</p>
      : current.error ? <div className={css.empty}><h3>{current.error==="missing"?"მოდელი აღარ ჩანს კატალოგში":"მონაცემები ვერ ჩაიტვირთა"}</h3><p>თავსებადობაზე დასკვნას ვერ გავაკეთებთ.</p>{current.error==="failed" && <button type="button" className={ui.secondaryAction} onClick={()=>{setState(null);setRetry(n=>n+1);}}>ხელახლა ცდა</button>}<Link href="/info/contact" onNavigate={close} className={ui.quietAction}>დაგვიკავშირდი</Link></div>
      : current.result && <>
        <header className={css.heading}><p>შენი ტექნიკა</p><h3>{current.result.machine.name}</h3><Link href={current.result.machine.href} onNavigate={close} className={ui.quietAction}>მოდელის მონაცემები</Link></header>
        {saved.includes(id) ? <p className="text-sm font-semibold text-accent">შენახულია ამ ბრაუზერში</p> : <button type="button" data-testid="save-equipment" className={ui.secondaryAction} disabled={saved.length>=10} onClick={()=>{const next=readSaved(key);if(!next.includes(id)&&next.length<10){persist([...next,id]);void reportDecisionEvent("equipment_saved");}else setMessage("მაქსიმუმ 10 მოდელის შენახვაა შესაძლებელი.");}}>ჩემი ტექნიკის შენახვა</button>}
        {current.result.candidates.length===0 && <div className={ui.notice}>ამ მოდელისთვის კატალოგში ნაწილის პირდაპირი კავშირი ჯერ არ არის მითითებული. ეს არ ნიშნავს, რომ შესაბამისი ნაწილი არ არსებობს.</div>}
        {headings.map(h=>{const items=current.result!.candidates.filter(c=>c.evidence===h.evidence);return items.length>0&&<section key={h.evidence} className={css.role} data-evidence={h.evidence}>
          <h4>{h.title} · {items.length}</h4><p>{h.text}</p>
          {items.map(c=><div key={c.id} className={css.groupRow}><Link href={c.href} onNavigate={close} className={css.groupLink}><span>{c.name}<small>{c.type}</small></span><ChevronIcon size={16}/></Link>{c.reason&&<p className={css.unknown}>{c.reason}</p>}</div>)}
        </section>;})}
        <Link href="/info/contact" onNavigate={close} className={ui.quietAction}>თავსებადობის დაზუსტება</Link>
      </>}
    </div>
  </div>;
}
