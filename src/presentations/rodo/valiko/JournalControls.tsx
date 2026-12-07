"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { reportDecisionEvent } from "@/lib/analytics/client";
import css from "./journal.module.css";

const mediaRoot = "/valiko/journal-v1";

export function SharePage() {
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  async function share() {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    setStatus("");
    setManualUrl("");
    if (navigator.share) {
      try {
        await navigator.share({ title: "გაიცანით ვალიკო", url: url.href });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url.href);
      setStatus("ბმული დაკოპირებულია");
    } catch {
      setManualUrl(url.href);
    }
  }
  return <div className={css.share}>
    <button type="button" onClick={share}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/></svg>
      გაზიარება
    </button>
    <span aria-live="polite">{status}</span>
    {manualUrl && <label>დასაკოპირებელი ბმული<input readOnly value={manualUrl} onFocus={event => event.target.select()} autoFocus /></label>}
  </div>;
}

export function StoryDetails({ children }: { children: ReactNode }) {
  return <details data-story="valiko">
    <summary onClick={event => {
      if (!event.currentTarget.closest("details")?.open) {
        void reportDecisionEvent("valiko_story_open");
      }
    }}>
      <span data-expand>სრული ისტორიის წაკითხვა</span>
      <span data-collapse>ისტორიის აკეცვა</span>
    </summary>
    {children}
  </details>;
}

export function HeroFilm() {
  const intro = useRef<HTMLVideoElement>(null);
  const loop = useRef<HTMLVideoElement>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">();
  const [inLoop, setInLoop] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const wantsPlay = useRef(true);
  useEffect(() => {
    const screen = matchMedia("(max-width: 660px)");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const size = () => { setDevice(screen.matches ? "mobile" : "desktop"); setUnavailable(false); };
    const preference = () => {
      wantsPlay.current = !motion.matches;
      if (motion.matches) { intro.current?.pause(); loop.current?.pause(); }
    };
    preference();
    size();
    screen.addEventListener("change", size);
    motion.addEventListener("change", preference);
    return () => { screen.removeEventListener("change", size); motion.removeEventListener("change", preference); };
  }, []);
  useEffect(() => {
    const active = inLoop ? loop.current : intro.current;
    if (device && wantsPlay.current && active) void active.play().catch(() => {});
  }, [device, inLoop]);
  function toggle() {
    const active = inLoop ? loop.current : intro.current;
    if (!active) return;
    wantsPlay.current = active.paused;
    if (active.paused) void active.play().catch(() => setPlaying(false));
    else active.pause();
  }
  return <figure className={css.heroFilm}>
    <div className={css.screen}>
      <picture><source media="(max-width: 660px)" srcSet={mediaRoot + "/mobile-poster.webp"}/>
        <img width="720" height="406" src={mediaRoot + "/desktop-poster.webp"} alt="ვალიკო კაბინეტში, სამუშაო მაგიდასთან" fetchPriority="high"/></picture>
      {device && !unavailable && (["start", "loop"] as const).map(stage => {
        const isLoop = stage === "loop";
        const active = isLoop === inLoop;
        const base = mediaRoot + "/" + device + "-" + stage;
        return <video key={base} ref={isLoop ? loop : intro} muted playsInline loop={isLoop}
          preload={active || playing ? "auto" : "none"} aria-hidden="true" data-visible={active}
          onPlaying={() => { if (active) setPlaying(true); }} onPause={() => { if (active) setPlaying(false); }}
          onEnded={() => { if (!isLoop) setInLoop(true); }} onError={() => { if (active) { setUnavailable(true); setPlaying(false); } }}>
          <source src={base + ".webm"} type="video/webm"/><source src={base + ".mp4"} type="video/mp4"/>
        </video>;
      })}
      {device && !unavailable && <button type="button" className={css.filmButton} onClick={toggle} aria-label={playing ? "ვიდეოს შეჩერება" : "ვიდეოს გაშვება"}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="currentColor">{playing ? <path d="M5 3h3.5v14H5zm6.5 0H15v14h-3.5z"/> : <path d="M5 3l12 7-12 7z"/>}</svg>
      </button>}
    </div>
    <figcaption><span className={css.filmDot}/>კაბინეტიდან საქართველოს რეგიონებში</figcaption>
  </figure>;
}
