"use client";

import { useEffect, useState } from "react";
import css from "./soil.module.css";

export function SharePlot({ href }: { href: string }) {
  const [state,setState] = useState<"copied" | "manual" | null>(null);
  // A direct share can land before the streamed results exist in the document.
  useEffect(()=>{
    const frame = requestAnimationFrame(()=>{
      const section = document.getElementById("task-products");
      if (location.hash==="#task-products" && section && section.getBoundingClientRect().top>=innerHeight) {
        section.scrollIntoView({behavior:"instant"});
      }
    });
    return ()=>cancelAnimationFrame(frame);
  },[href]);
  const link = () => new URL(href,window.location.origin).href;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      setState("copied");
    } catch {
      setState("manual");
    }
  }
  return <>
    <button type="button" className={css.switch} onClick={copy} aria-live="polite">
      {state==="copied" ? "ბმული დაკოპირებულია" : "ბმულის კოპირება"}
    </button>
    {state==="manual" && <input className={css.manual} aria-label="შერჩევის ბმული" readOnly value={link()} onFocus={e=>e.target.select()}/>}
  </>;
}
