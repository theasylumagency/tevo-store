"use client";

import { useEffect, useRef, useState } from "react";
import { scrubPlot } from "@/lib/analytics/search-sample";
import { needsModel } from "./plot-meaning";
import type { PlotStep } from "./plot-offers";
import { plotLink } from "./plot-state";

export function usePlotMeaning(turn: string) {
  const request=useRef<AbortController|null>(null);
  const [thinking,setThinking]=useState(false);
  useEffect(()=>()=>{
    request.current?.abort();
    request.current=null;
  },[turn]);
  function interpret(raw:string,voice:boolean,previous:PlotStep|undefined,complete:(facts:unknown)=>void) {
    request.current?.abort();
    if(!needsModel(raw,voice,previous)) {complete(null);return;}
    const controller=new AbortController();
    request.current=controller;
    const hash=previous ? plotLink(previous).split("#")[1] : undefined;
    setThinking(true);
    void fetch("/api/storefront/plot-intent",{
      method:"POST",credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",
      headers:{"Content-Type":"application/json"},
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(9500)]),
      body:JSON.stringify({text:scrubPlot(raw),previous:hash}),
    }).then(async res=>res.ok ? (await res.json()).facts : null).catch(()=>null).then(facts=>{
      if(controller.signal.aborted) return;
      request.current=null;
      setThinking(false);
      complete(facts);
    });
  }
  return {thinking,interpret};
}
