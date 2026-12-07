"use client";

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { valikoShareTitle } from "./share";
import css from "./journal.module.css";

const mediaRoot = "/valiko/journal-v1";

const noSubscription = () => () => {};
const canShare = () => typeof navigator.share === "function";

export function SharePage({ url }: { url: string }) {
  const nativeShare = useSyncExternalStore(noSubscription, canShare, () => false);
  const [feedback, setFeedback] = useState<"idle" | "copied" | "manual">("idle");
  const manual = useRef<HTMLInputElement>(null);
  const encoded = encodeURIComponent(url);
  const links = [
    { name: "Facebook", href: "https://www.facebook.com/sharer/sharer.php?u=" + encoded },
    { name: "WhatsApp", href: "https://wa.me/?text=" + encoded },
    { name: "Telegram", href: "https://t.me/share/url?url=" + encoded + "&text=" + encodeURIComponent(valikoShareTitle) },
  ];

  useEffect(() => {
    if (feedback === "manual") {
      manual.current?.focus();
      manual.current?.select();
    }
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback("copied");
    } catch {
      setFeedback("manual");
    }
  }

  async function share() {
    setFeedback("idle");
    try {
      await navigator.share({ title: valikoShareTitle, url });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setFeedback("manual");
    }
  }

  return <div className={css.share} role="group" aria-label="ვალიკოს გვერდის გაზიარება">
    <div className={css.shareActions}>
      {links.map(link => <a key={link.name} href={link.href} target="_blank" rel="noopener noreferrer"
        aria-label={link.name + "-ზე გაზიარება"}>{link.name}</a>)}
      <button type="button" onClick={copy}>ბმულის კოპირება</button>
      {nativeShare && <button type="button" onClick={share}>სხვა აპები…</button>}
    </div>
    <span role="status">{feedback === "copied" ? "ბმული დაკოპირებულია" : ""}</span>
    {feedback === "manual" && <label>დააკოპირე ბმული
      <input ref={manual} readOnly value={url} onFocus={event => event.target.select()}/>
    </label>}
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
