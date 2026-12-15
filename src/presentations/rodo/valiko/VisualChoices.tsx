import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Example, Visual } from "./visit";
import css from "./comparison.module.css";

function Wheel({x,r}: {x:number;r:number}) {
  return <g transform={`translate(${x} ${112-r})`}>
    <circle r={r-1.7} stroke="#211f1c" strokeWidth="3.5" strokeDasharray={r > 18 ? "5 2" : "3 1.5"} fill="#262521"/>
    <circle r={r*.72} fill="none" stroke="#68655c" strokeWidth="1"/>
    <circle r={r*.52} fill="#f3ece0"/>
    <circle r={r*.36} fill="#74716a"/>
    <circle r={r*.18} fill="#242320"/>
  </g>;
}

// Side profiles identify shapes only. Never represent these as models for sale.
function Profile({kind}: {kind:Example}) {
  const orange="#f05a24", black="#262521", steel="#74716a";
  return <svg viewBox="0 0 200 126" aria-hidden="true" focusable="false" className={css.profile}>
    <ellipse cx="100" cy="112" rx="85" ry="3.2" fill="#d7d0c4"/>
    {kind==="tractor" && <>
      <path d="M48 77h109l-4 14H54zM113 50h5v18h-5zM146 28h5v37h-5z" fill={black}/>
      <path d="M25 72l4-18 10-6 51 1 19 20 42-7 24 21H25z" fill={orange}/>
      <path d="M105 49l-6-15m-7 2 16-6M49 49V23l-5-5m98 11H98" fill="none" stroke={black} strokeWidth="4"/>
      <path d="M112 43l20 2 4-14 6 2-3 18h-26zM21 79h29v9H21z" fill={black}/>
      <path d="M91 21l10-5h64l4 7-77 3zM112 64a38 38 0 0 1 64 3l-5 3a33 33 0 0 0-55-2z" fill={orange}/>
      <path d="M28 60h12l-3 10H27zm28-5h29v4H56zM64 62h20v3H64z" fill={black}/>
      <path d="M32 54h10v5H30z" fill="white"/>
      <path d="M76 72h30v7H76zm9 12h18v4H85z" fill={steel}/>
      <Wheel x={53} r={21}/><Wheel x={143} r={33}/>
    </>}
    {kind==="quad" && <>
      <path d="M28 76l8-18 36-8 12-12 11 5 17 14 46-4 21 15-37 7-20 16H72L55 75z" fill={black}/>
      <path d="M62 81h20l8 9h30l7-12 26-5M79 55 91 33l-14-1" fill="none" stroke={black} strokeWidth="5" strokeLinejoin="round"/>
      <path d="M30 61l28-7 21-10 17 8-20 20-16-9-37 10zm87-3 35-7 17 4 13 12-33-6-27 16h-12z" fill={orange}/>
      <path d="M85 65h24v16H85zM22 71h13v8H22z" fill={steel}/>
      <path d="M131 47h36m-127 4h26m27 3 19 2 19-5" fill="none" stroke={black} strokeWidth="4" strokeLinecap="round"/>
      <path d="M34 60l14-2-6 6-9 1z" fill="white"/>
      <Wheel x={51} r={23}/><Wheel x={149} r={23}/>
    </>}
    {kind==="rider" && <>
      <path d="M43 72h118v15H43zM102 69l-9-22 5-2 14 24zm14-21h20v22h-20z" fill={black}/>
      <path d="M36 74l1-18 11-6 36 2 16 18 33-4 25-10 10 20H37z" fill={orange}/>
      <path d="M83 46l19-7m18 9 20 1 8-23" fill="none" stroke={black} strokeWidth="7" strokeLinecap="round"/>
      <path d="M68 90h57l7 9H60zM35 63h23v7H35z" fill={steel}/>
      <path d="M59 98h80v7H59zM42 56h27v4H42z" fill={orange}/>
      <path d="M74 88h37v4H74zM52 103h19v4H52z" fill={black}/>
      <Wheel x={45} r={14}/><Wheel x={149} r={21}/>
    </>}
    {kind==="walk" && <>
      <path d="M43 69h71l53-47h18M97 78l37 7v18" fill="none" stroke={black} strokeWidth="6" strokeLinejoin="round"/>
      <path d="M53 41h40v27H49zM106 60l50-33 3 4-48 36z" fill={orange}/>
      <path d="M46 56h30v12H46zm12-20h15v5H58zm76 54h24v6h-24z" fill={black}/>
      <path d="M57 69h60l7 7H49z" fill={orange}/>
      <Wheel x={89} r={23}/>
    </>}
  </svg>;
}

function Photo({item}: {item:Extract<Visual,{kind:"product"}>}) {
  const [failed, setFailed] = useState(false);
  if (!item.image || failed) return null;
  return <Image src={item.image} width={330} height={210} sizes="(max-width: 760px) 30vw, 260px"
    className={css.samplePhoto} alt="" onError={()=>setFailed(true)}/>;
}

export function VisualChoices({ items, busy, choose }: {items:Visual[];busy:boolean;choose:(label:string)=>void}) {
  const examples = items[0].kind === "example";
  return <div className={css.gallery} role="group" aria-label={examples ? "ტექნიკის ტიპები" : "მოდელები კატალოგიდან"}>
    <div className={css.visuals} style={{gridTemplateColumns:`repeat(${items.length},minmax(0,1fr))`}}>
      {items.map(item=>item.kind === "example"
        ? <button key={item.id} type="button" className={css.sample} disabled={busy} onClick={()=>choose(item.label)}>
            <Profile kind={item.id}/><span>{item.label}</span>
          </button>
        : <Link key={item.id} href={item.href} prefetch={false} className={css.sample}>
            <Photo item={item}/><span>{item.label} <span aria-hidden="true">↗</span></span>
          </Link>)}
    </div>
  </div>;
}
