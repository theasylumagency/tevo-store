"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Destination } from "@/lib/delivery/tariff";
import { formatTetri } from "@/lib/money";
import type { CartDestination } from "./CartProvider";
import { readDraft, saveDestination } from "./checkout-draft";
import { indexDestinations, searchDestinations, selectedCode } from "./destination-search";
import styles from "./purchase.module.css";

type Draft = {draftKey:string; checkoutId:string | null; destination?:CartDestination; setDestination:(choice:CartDestination)=>void};
type Result = {revision:number; attempt:number; rows:Destination[] | null};
const empty:Destination[] = [];

/** Never display a price from a selection that has not resolved in this revision. */
export function useDestination(revision?:number, draft?:Draft) {
  const [localChoice, setLocalChoice] = useState(() => {
    const saved = draft && readDraft(draft.draftKey,draft.checkoutId);
    return {id:saved?.destinationId ?? "", code:saved?.postalCode ?? ""};
  });
  const choice = draft?.destination ?? localChoice;
  const [result,setResult] = useState<Result>();
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    if (!revision || (result?.revision === revision && result.attempt === attempt)) return;
    const abort = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => abort.abort(),12000);
    fetch("/api/delivery/destinations?revision=" + revision, {cache:"no-store",signal:abort.signal})
      .then(async response => {
        if (!response.ok) throw new Error("Directory unavailable");
        const data = await response.json();
        if (data.revision !== revision || !Array.isArray(data.destinations) || !data.destinations.length)
          throw new Error("Directory changed");
        if (active) setResult({revision,attempt,rows:data.destinations});
      })
      .catch(() => {if (active) setResult({revision,attempt,rows:null});})
      .finally(() => window.clearTimeout(timeout));
    return () => {active = false; window.clearTimeout(timeout); abort.abort();};
  }, [revision,attempt,result]);

  const current = result && result.revision === revision && result.attempt === attempt ? result : null;
  const rows = current?.rows ?? empty;
  const selected = choice.id ? rows.find(row => row.id === choice.id) : undefined;
  const code = selected?.codes?.includes(choice.code) ? choice.code : "";
  function choose(row?:Destination, query = "") {
    const next = {id:row?.id ?? "", code:row ? selectedCode(row,query) : ""};
    if (next.id === choice.id && next.code === choice.code) return;
    if (draft) {
      draft.setDestination(next);
      saveDestination(draft.draftKey,draft.checkoutId,next.id,next.code);
    } else setLocalChoice(next);
  }
  return {rows,selected,code,choose,retired:Boolean(choice.id && rows.length && !selected),
    failed:current?.rows === null, retry:() => setAttempt(n=>n+1)};
}

function details(row:Destination) {
  return [...new Set([row.unit,row.area,row.region].filter(Boolean))].join(" · ");
}

type Props = {
  directory:ReturnType<typeof useDestination>;
  optional?:boolean;
  error?:string;
  fee?:number | null;
  recheck?:()=>void;
};

export function DestinationPicker({directory,optional,error,fee,recheck}:Props) {
  const {rows,selected,code,choose,retired,failed} = directory;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query,setQuery] = useState("");
  const [open,setOpen] = useState(false);
  const [active,setActive] = useState(-1);
  useLayoutEffect(() => () => {setOpen(false);setActive(-1);setQuery("");},[]);
  const index = useMemo(() => indexDestinations(rows),[rows]);
  const hasCodes = useMemo(() => rows.some(row=>row.codes?.length),[rows]);
  const matches = useMemo(() => searchDestinations(index,query),[index,query]);
  const options = matches.slice(0,20);
  const expanded = open && !selected && Boolean(query.trim()) && options.length > 0;
  const highlighted = expanded ? options[active] : undefined;
  const hint = failed ? "დასახლებების სია ვერ ჩაიტვირთა."
    : !rows.length ? "დასახლებების სია იტვირთება…"
    : retired ? "არჩეული დასახლება სიაში აღარ არის. გთხოვთ, შეარჩიოთ ხელახლა."
    : !query.trim() ? (hasCodes ? "მოძებნეთ სახელით, მუნიციპალიტეტით ან საფოსტო ინდექსით." : "მოძებნეთ სახელით ან მუნიციპალიტეტით.")
    : !matches.length ? "დასახლება ვერ მოიძებნა. სცადეთ მხოლოდ სახელით ძებნა."
    : matches.length > 1 && /^\d{4}$/.test(query.trim()) ? "ამ ინდექსს რამდენიმე დასახლება შეესაბამება. აირჩიეთ თქვენი დასახლება."
    : matches.length > options.length ? "ძიების დასაზუსტებლად დაამატეთ მუნიციპალიტეტი."
    : "აირჩიეთ დასახლება სიიდან.";
  useEffect(() => {
    input.current?.setCustomValidity(optional || selected ? "" : "აირჩიეთ დასახლება სიიდან.");
  },[optional,selected]);
  useEffect(() => {
    if (highlighted) document.getElementById(id + "-" + highlighted.id)?.scrollIntoView({block:"nearest"});
  },[highlighted,id]);
  function pick(row:Destination) {
    choose(row,query);
    setOpen(false);
    setActive(-1);
    setQuery("");
    input.current?.focus({preventScroll:true});
  }
  function edit(value:string) {
    choose();
    setQuery(value);
    setOpen(true);
    setActive(-1);
  }
  return <div className={styles.label} onBlur={e=>{
    if (!e.currentTarget.contains(e.relatedTarget)) {setOpen(false); setActive(-1);}
  }}>
    <label htmlFor={id} className={styles.labelText}>ქალაქი, დაბა ან სოფელი{optional && " (არასავალდებულო)"}</label>
    <div className={styles.destinationSearch}>
      <input id={id} className={styles.field} ref={input} type="text" role="combobox" autoComplete="off"
        spellCheck={false} maxLength={120} value={selected?.name ?? query} required={!optional}
        aria-autocomplete="list" aria-expanded={expanded} aria-controls={expanded ? id+"-list" : undefined}
        aria-activedescendant={highlighted ? id+"-"+highlighted.id : undefined}
        aria-invalid={Boolean(error)} aria-describedby={id+"-hint"} placeholder="ჩაწერეთ დასახელება"
        onChange={event=>{event.stopPropagation();edit(event.target.value);}}
        onFocus={event=>{setOpen(true); if (selected) event.target.select();}}
        onClick={()=>setOpen(true)}
        onKeyDown={event=>{
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {setOpen(false);setActive(-1);}
          if (event.key === "Enter" && !selected) {
            event.preventDefault();
            if (highlighted) pick(highlighted); else setOpen(true);
          }
          if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length) {
            event.preventDefault();
            setOpen(true);
            setActive(event.key === "ArrowDown" ? (active+1)%options.length
              : active<=0 ? options.length-1 : active-1);
          }
        }}/>
      {selected && <button type="button" onClick={()=>{edit("");input.current?.focus();}}>შეცვლა</button>}
    </div>
    {expanded && <div role="listbox" id={id+"-list"} aria-label="დასახლებები" className={styles.destinationOptions}>
      {options.map(row=><button type="button" role="option" key={row.id} id={id+"-"+row.id} tabIndex={-1}
        aria-selected={highlighted===row} onMouseDown={event=>event.preventDefault()} onClick={()=>pick(row)}>
        <strong>{row.kind} {row.name}</strong><span>{details(row)}</span>
      </button>)}
    </div>}
    <div className={styles.fieldHint} id={id+"-hint"} role="status">
      {selected ? <>
        {selected.kind} · {details(selected)}{code && " · "+code}
        {fee != null && <strong className={styles.destinationFee}>მიწოდება · {fee ? formatTetri(fee) : "უფასო"}</strong>}
      </> : <>
        {hint} {failed && <button type="button" className="underline" onClick={()=>{directory.retry();recheck?.();}}>ხელახლა ცდა</button>}
        {(failed || (query.trim() && rows.length>0 && !matches.length)) && <> <Link className="underline" href="/info/contact">დაგვიკავშირდით</Link></>}
      </>}
      {error && <span className={styles.fieldError}>{error}</span>}
    </div>
    {selected && <>
      <input type="hidden" name="destinationId" value={selected.id}/>
      <input type="hidden" name="region" value={selected.region}/>
      <input type="hidden" name="city" value={selected.name}/>
      {code && <input type="hidden" name="postalCode" value={code}/>}
    </>}
  </div>;
}
