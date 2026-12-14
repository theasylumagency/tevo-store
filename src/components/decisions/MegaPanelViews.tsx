"use client";

import { useEquipment } from "@/components/badges/EquipmentSelection";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogSearchIndex } from "@/lib/catalog/search";
import { decisionTasks, getDecisionTask } from "@/lib/decisions/tasks";
import { equipmentOptions, readBudget, workGroups, budgetThresholds, type EquipmentResult, type WorkNeed } from "@/lib/decisions/mega-panel";
import { CategoryIcon, ChevronIcon } from "@/components/StoreIcons";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { formatPrice } from "@/lib/format";
import { PanelProductCard } from "./PanelProductCard";
import ui from "@/components/storefront/foundation.module.css";
import css from "./mega-panel.module.css";

type Close=()=>void;
export function WorkView({index,initialTask,close,openEquipment,maxQuantity,soilGuide}:{soilGuide?:boolean;index:CatalogSearchIndex;initialTask?:string;close:Close;openEquipment:(task:string)=>void;maxQuantity:number}) {
  const tasks=decisionTasks(soilGuide).filter(t=>t.id!=="parts"&&workGroups(t,index,"all",null).length>0);
  const [taskId,setTaskId]=useState(initialTask&&tasks.some(t=>t.id===initialTask)?initialTask:"");
  const [detail,setDetail]=useState(Boolean(taskId));
  const [need,setNeed]=useState<WorkNeed>("all");
  const [rawBudget,setBudget]=useState("");
  const contentRef=useRef<HTMLDivElement>(null);
  const railRef=useRef<HTMLElement>(null);
  const task=getDecisionTask(taskId,soilGuide);
  const budget=need==="machine"?readBudget(rawBudget):null;
  const roles=task?workGroups(task,index,need,budget??null):[];
  function selectTask(id:string) {
    if(taskId!==id){setTaskId(id);setNeed("all");setBudget("");}
    setDetail(true);
    const selected=getDecisionTask(id);
    if(selected)void reportDecisionEvent(selected.event);
    if(window.matchMedia("(max-width:1023px)").matches)requestAnimationFrame(()=>contentRef.current?.focus());
  }
  function back(){
    setDetail(false);
    requestAnimationFrame(()=>railRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus());
  }
  return <div className={css.work} data-testid="mega-work" data-detail={detail}>
    <nav className={css.rail} ref={railRef} aria-label="სამუშაოები">
      <p className={css.railTitle}>რა სამუშაო გაქვს?</p>
      {tasks.map(t=><button key={t.id} type="button" data-task-id={t.id} aria-pressed={taskId===t.id} className={css.railButton} onClick={()=>selectTask(t.id)}>
        <CategoryIcon category={t.icon} size={23}/><span>{t.title}</span><ChevronIcon size={15}/>
      </button>)}
      {!tasks.length&&<p className="p-3 text-sm text-ink-2">შესაბამისი ჯგუფები ჯერ არ ჩანს.</p>}
    </nav>
    <div className={css.content} ref={contentRef} tabIndex={-1}>
      {task?<>
        <button type="button" className={css.mobileBack} onClick={back}><ChevronIcon size={16} className="rotate-180"/>ყველა სამუშაო</button>
        <header className={css.heading}><h3>{task.title}</h3><p>{task.intro}</p></header>
        {soilGuide && task.id === "soil" && <Link href="/choose/plot" onNavigate={close} className={ui.primaryAction}>ტექნიკის შერჩევა ნაკვეთის მიხედვით</Link>}
        <div className={css.chips} aria-label="რა გჭირდება">
          {([["all","ყველა ვარიანტი"],["machine","ტექნიკას ვეძებ"],["existing","ტექნიკა უკვე მაქვს"]] as const).map(([v,label])=>
            <button key={v} type="button" aria-pressed={need===v} className={css.chip} onClick={()=>{setNeed(v);if(v==="existing")openEquipment(task.id);}}>{label}</button>)}
        </div>
        {need==="existing"?<button type="button" className={ui.primaryAction} onClick={()=>openEquipment(task.id)}>ნაწილები ჩემი ტექნიკისთვის</button>:<>
          {need==="machine"&&<div className={css.fieldset}>
            <p className="font-medium">ტექნიკის ბიუჯეტი</p>
            <div className={css.chips}><button type="button" aria-pressed={!rawBudget} className={css.chip} onClick={()=>setBudget("")}>ნებისმიერი</button>
              {budgetThresholds(task,index).map(n=><button key={n} type="button" aria-pressed={budget===n} className={css.chip} onClick={()=>setBudget(String(n))}>{formatPrice(n)}-მდე</button>)}
            </div>
            <label className="text-sm text-ink-2">სხვა მაქსიმალური ფასი (₾)<input className={css.input} value={rawBudget} inputMode="decimal" maxLength={12} onChange={e=>setBudget(e.target.value)} aria-invalid={budget===undefined} placeholder="თანხა" data-testid="work-budget"/></label>
            {budget===undefined?<span role="alert" className="text-sm text-warn">ჩაწერე სწორი თანხა.</span>:budget!==null&&<p className="text-xs text-ink-2">მხოლოდ ტექნიკის ფასი, მიწოდების გარეშე.</p>}
          </div>}
          {budget!==undefined&&<section className={css.roles} aria-label="სამუშაოს მიხედვით პროდუქტების ჯგუფები">
            <h4>რა შეგიძლია განიხილო</h4>
            {roles.map(role=><div className={css.role} key={role.role}>
              <h5>{role.label}</h5>
              {role.groups.map(g=><div className={css.groupRow} key={g.id}>
                <Link href={g.href} onNavigate={close} className={css.groupLink}><span>{g.label}</span><span>{g.count} პროდუქტი</span><ChevronIcon size={16}/></Link>
                {budget!==null&&g.unknown>0&&<p className={css.unknown}>ფასი დასაზუსტებელია კიდევ {g.unknown} პროდუქტზე.</p>}
                {g.previews.length>0&&(role.role==="machine"?<div className={css.previewGrid}>
                  {g.previews.map(p=><PanelProductCard key={p.id} product={p} maxQuantity={maxQuantity} close={close}/>)}
                </div>:<details className={css.previewDetails}><summary>კატალოგის მაგალითები</summary><div className={css.previewGrid}>
                  {g.previews.map(p=><PanelProductCard key={p.id} product={p} maxQuantity={maxQuantity} close={close}/>)}
                </div></details>)}
              </div>)}
            </div>)}
            {!roles.length&&<p className={ui.notice}>ამ არჩევანისთვის ჯგუფი ვერ მოიძებნა.</p>}
            <p className="text-xs text-ink-2">ნაჩვენებია კატალოგის მაგალითები, არა შესაფერისობის მიხედვით შერჩეული მოდელები.</p>
          </section>}
        </>}
        <details className={css.details}><summary>შერჩევისას გასათვალისწინებელი</summary><div className="mt-3 space-y-2">
          {task.questions.map(q=><p key={q.title} className="text-sm text-ink-2">{q.detail}</p>)}
          <p className="text-sm font-medium">{task.caution}</p>
        </div></details>
      </>:<div className={css.empty}><h3>აირჩიე სამუშაო</h3><p>ნახე ტექნიკისა და აღჭურვილობის შესაბამისი ჯგუფები.</p></div>}
    </div>
  </div>;
}

const headings = [
  { evidence: "fits", title: "ამ მოდელზე მითითებული თავსებადობა", text: "კატალოგში კონკრეტული მოდელია მითითებული." },
  { evidence: "same_size", title: "ზომით ემთხვევა — გადაამოწმე", text: "ზომის დამთხვევა სრულ თავსებადობას არ ადასტურებს." },
  { evidence: "parameter", title: "მახასიათებლით ემთხვევა", text: "შეადარე ნაწილის სამაგრი, ლილვი და ზუსტი მოდელი." },
  { evidence: "related", title: "კატალოგში დაკავშირებული ნაწილები", text: "თავსებადობა დასაზუსტებელია." },
] as const;
type EquipmentState = { id: string; result: EquipmentResult | null; error: "missing" | "failed" | null };
export function EquipmentView({ index, close, modelId, initialQuery, agrotrade, initialBrand, taskContext, maxQuantity, contactAvailable }: { index: CatalogSearchIndex; close: Close; agrotrade?:boolean; initialQuery?:string; modelId?:string; initialBrand?:string; taskContext?:string; maxQuantity:number; contactAvailable:boolean }) {
  const options = useMemo(()=>equipmentOptions(index,agrotrade),[index,agrotrade]);
  const brands = useMemo(()=>[...new Map(options.map(p=>[p.brandId!,p.brandName ?? p.brandId!])).entries()].sort((a,b)=>a[1].localeCompare(b[1],"ka")),[options]);
  const equipment = useEquipment();
  const saved = equipment.saved;
  const [brand, setBrand] = useState(initialBrand && brands.some(([id])=>id===initialBrand)?initialBrand:"");
  const initial = initialQuery ? undefined : options.find(p => p.id === (modelId ?? equipment.active) && (!initialBrand || p.brandId === initialBrand) &&
    (!taskContext || getDecisionTask(taskContext,agrotrade)?.types.includes(p.typeId)));
  const [id, setLocalId] = useState(initial?.id ?? "");
  function setId(value: string) {
    setLocalId(value);
    equipment.select(value);
  }
  const task=getDecisionTask(taskContext,agrotrade);
  const [type,setType]=useState(task?.types.length===1?task.types[0]:"");
  const [query,setQuery]=useState(initialQuery ?? "");
  const [detail,setDetail]=useState(Boolean(modelId && initial));
  const resultRef=useRef<HTMLDivElement>(null);
  const controlRef=useRef<HTMLSelectElement>(null);
  const [state, setState] = useState<EquipmentState | null>(null);
  const [retry, setRetry] = useState(0);
  const [message,setMessage] = useState("");
  const types=index.types.filter(t=>options.some(p=>p.typeId===t.id));
  const needle=query.trim().toLocaleLowerCase();
  const models=options.filter(p=>(!brand||p.brandId===brand)&&(!type||p.typeId===type)&&(!needle||[p.name,p.model,p.brandName,...p.codes].some(v=>v?.toLocaleLowerCase().includes(needle))));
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
    if(option){setBrand(option.brandId ?? "");setType(option.typeId);setQuery("");}
    if(!modelId)setDetail(false);
    if(modelId){setDetail(true);if(window.matchMedia("(max-width:1023px)").matches)requestAnimationFrame(()=>resultRef.current?.focus());}
    if(modelId!==id)setState(null);setId(modelId);setMessage("");
  }
  function persist(value: string, add: boolean) {
    if (!equipment.save(value, add)) { setMessage("ცვლილება ვერ შეინახა. გადაამოწმე შენახული მოდელების სია."); return; }
    if (!add && id === value) { setId(""); setState(null); setDetail(false); }
    if (add) void reportDecisionEvent("equipment_saved");
    setMessage("ცვლილება შენახულია ამ ბრაუზერში.");
  }
  return <div className={css.equipment} data-testid="mega-equipment" data-detail={detail}>
    <div className={css.equipmentControls}>
      <header className={css.heading}><h3>რა ტექნიკა გაქვს?</h3>{task&&task.id!=="parts"&&<p>სამუშაო: {task.title}</p>}<p>მოძებნე ზუსტი მოდელი.</p>
        {agrotrade && <Link href="/choose/parts#task-products" onNavigate={close} className={ui.quietAction}>ყველა ნაწილი და დანადგარი</Link>}</header>
      {saved.length>0 && <div className={css.fieldset}><h4 className="font-semibold">შენახული ტექნიკა</h4>
        {saved.map(value=><div className="flex items-center gap-2" key={value}><button type="button" className={css.savedButton} aria-pressed={id===value} onClick={()=>select(value)}>{options.find(p=>p.id===value)?.name ?? "მოდელი მიმდინარე სიაში აღარ ჩანს"}</button>
          <button type="button" className={css.remove} aria-label={"ამოღება: " + (options.find(p=>p.id===value)?.name ?? "მოდელი")} onClick={()=>persist(value, false)}>ამოღება</button></div>)}
      </div>}
      <label className={css.fieldset}><span className="font-medium">ტექნიკის ტიპი</span>
        <select className={css.input} value={type} data-testid="equipment-type" onChange={e=>{setType(e.target.value);setId("");setState(null);setDetail(false);}}><option value="">ყველა ტიპი</option>{types.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select>
      </label>
      <label className={css.fieldset}><span className="font-medium">ბრენდი</span>
        <select className={css.input} value={brand} data-testid="equipment-brand" onChange={e=>{setBrand(e.target.value);setId("");setState(null);setDetail(false);}}>
          <option value="">ყველა ბრენდი</option>{brands.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className={css.fieldset}><span className="font-medium">მოდელის ან კოდის ძიება</span><input className={css.input} value={query} maxLength={120} onChange={e=>{setQuery(e.target.value);setId("");setState(null);setDetail(false);}} data-testid="equipment-query" placeholder="მაგ. 170B"/></label>
      <label className={css.fieldset}><span className="font-medium">მოდელი · {models.length} ვარიანტი</span>
        <select ref={controlRef} className={css.input} value={models.some(p=>p.id===id)?id:""} data-testid="equipment-model" onChange={e=>select(e.target.value)}>
          <option value="">აირჩიე ზუსტი მოდელი</option>
          {types.filter(t=>models.some(p=>p.typeId===t.id)).map(t=><optgroup key={t.id} label={t.label}>{models.filter(p=>p.typeId===t.id).map(p=><option key={p.id} value={p.id}>{p.name}{p.model&&!p.name.includes(p.model)?" · "+p.model:""}</option>)}</optgroup>)}
        </select>
      </label>
      {id&&!detail&&<button type="button" className={ui.secondaryAction} onClick={()=>{setDetail(true);requestAnimationFrame(()=>resultRef.current?.focus());}}>არჩეული მოდელის ნახვა</button>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {contactAvailable?<><p className="text-sm text-ink-2">თუ მოდელი სიაში არ არის, დაგვიკავშირდი ზუსტი კოდით.</p><Link href="/info/contact" onNavigate={close} className={ui.quietAction}>მოდელის დაზუსტება</Link></>:<p className="text-sm text-ink-2">სიაში მხოლოდ მიმდინარე კატალოგის მოდელებია.</p>}
    </div>
    <div className={css.content} ref={resultRef} tabIndex={-1} aria-live="polite">
      <button type="button" className={css.mobileBack} onClick={()=>{setDetail(false);requestAnimationFrame(()=>controlRef.current?.focus());}}><ChevronIcon size={16} className="rotate-180"/>სხვა მოდელი</button>
      {!id ? <div className={css.empty}><h3>ნაწილები შენი ტექნიკისთვის</h3><p>აირჩიე მოდელი.</p></div>
      : !current ? <p role="status" className={ui.notice}>მონაცემები მოწმდება…</p>
      : current.error ? <div className={css.empty}><h3>{current.error==="missing"?"მოდელი აღარ ჩანს კატალოგში":"მონაცემები ვერ ჩაიტვირთა"}</h3><p>თავსებადობაზე დასკვნას ვერ გავაკეთებთ.</p>{current.error==="failed" && <button type="button" className={ui.secondaryAction} onClick={()=>{setState(null);setRetry(n=>n+1);}}>ხელახლა ცდა</button>}{contactAvailable&&<Link href="/info/contact" onNavigate={close} className={ui.quietAction}>დაგვიკავშირდი</Link>}</div>
      : current.result && <>
        <header className={css.heading}><p>შენი ტექნიკა</p><h3>{options.find(p=>p.id===id)?.variantLabel ?? current.result.machine.name}</h3><Link href={current.result.machine.href} onNavigate={close} className={ui.quietAction}>მოდელის მონაცემები</Link></header>
        {saved.includes(id) ? <p className="text-sm font-semibold text-accent">შენახულია ამ ბრაუზერში</p> : <button type="button" data-testid="save-equipment" className={ui.secondaryAction} disabled={saved.length>=10} onClick={()=>persist(id, true)}>ჩემი ტექნიკის შენახვა</button>}
        {current.result.candidates.length===0 && <div className={ui.notice}>ამ მოდელისთვის ნაწილი ჯერ ვერ მოვძებნეთ. თუ კონკრეტულ ნაწილს ეძებ, მოგვწერე მისი დასახელება და ტექნიკის მოდელი.</div>}
        {headings.map(h=>{const items=current.result!.candidates.filter(c=>c.evidence===h.evidence);return items.length>0&&<section key={h.evidence} className={css.role} data-evidence={h.evidence}>
          <h4>{h.title} · {items.length}</h4><p>{h.text}</p>
          <div className={css.previewGrid}>{items.map(c=><div key={c.id}><PanelProductCard product={c} evidence={c.evidence} maxQuantity={maxQuantity} close={close}/>{c.reason&&<p className={css.unknown}>{c.reason}</p>}</div>)}</div>
        </section>;})}
        {contactAvailable&&<Link href="/info/contact" onNavigate={close} className={ui.quietAction}>თავსებადობის დაზუსტება</Link>}
      </>}
    </div>
  </div>;
}
