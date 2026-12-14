import Link from "next/link";
import css from "./store.module.css";

export function Brand({ name }: { name: string }) {
  return <Link href="/" className={css.wordmark} aria-label={name + " — მთავარი"} data-store-wordmark="">
    <svg aria-hidden="true" viewBox="0 0 60 62" width="49" height="50">
      <path fill="currentColor" d="M0 44 25.5 0 43 30H32.5l-7-12.2L10.4 44zM22.5 30l3-5.2 3 5.2zM43 30h13a4 4 0 0 1 4 4H45.3z"/>
      <path fill="var(--leaf)" d="M20 34h25.3L51 44H37.5v17.5h-10V44H14.2z"/>
    </svg>
    <span>{name}</span>
  </Link>;
}

export function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={diagonal ? "M5 19 19 5M6 5h13v13" : "M3 12h18m-8-8 8 8-8 8"}/>
  </svg>;
}
