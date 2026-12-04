"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { OverlayDialog } from "@/components/OverlayDialog";
import { valikoDefaults, valikoFilms, type ValikoEditorial, type ValikoFilm } from "@/lib/homepage/model";
import css from "./valiko.module.css";

const media = "/valiko/v1";

function FilmPlayer({ film, title, onClose }: { film: ValikoFilm; title: string; onClose: () => void }) {
  const [mp4Only, setMp4Only] = useState(false);
  const [failure, setFailure] = useState<"webm" | "both" | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const path = media + "/" + film;

  function close() {
    video.current?.pause();
    onClose();
  }
  return <OverlayDialog open onClose={close} labelledBy="valiko-film-title" className={css.dialog}>
    <header className={css.playerHead}>
      <h2 id="valiko-film-title">{title}</h2>
      <button type="button" data-dialog-autofocus onClick={close}>დახურვა</button>
    </header>
    <video key={mp4Only ? "mp4" : "preferred"} ref={video} controls playsInline autoPlay preload="none"
      poster={path + "-poster.webp"} width="720" height="1280" aria-label={title}
      onError={event => {
        if (event.target === event.currentTarget) {
          const player = event.currentTarget;
          const final = mp4Only || player.currentSrc.endsWith(".mp4") || player.networkState === player.NETWORK_NO_SOURCE;
          setFailure(previous => previous === "both" || final ? "both" : "webm");
        }
      }}>
      {!mp4Only && <source src={path + ".webm"} type="video/webm"/>}
      <source src={path + ".mp4"} type="video/mp4" onError={() => setFailure("both")}/>
    </video>
    {failure && <div role="alert" className={css.error}>
      <p>{failure === "both" ? "ვიდეო ვერ ჩაირთო. სცადე მოგვიანებით." : "ამ ფორმატში ვიდეო ვერ ჩაირთო."}</p>
      {failure === "webm" && <button type="button" onClick={() => { setFailure(null); setMp4Only(true); }}>MP4-ით ნახვა</button>}
    </div>}
  </OverlayDialog>;
}

export function ValikoVideos({ content, covers }: { content: ValikoEditorial; covers?: Partial<Record<ValikoFilm,string>> }) {
  const [active, setActive] = useState<ValikoFilm | null>(null);
  const title = (film: ValikoFilm) => content.filmTitles[film] || valikoDefaults.filmTitles[film];
  return <div className={css.films} data-valiko-cover-ratio={covers ? "4:3" : undefined}>
    <h3>{content.shelfTitle || valikoDefaults.shelfTitle}</h3>
    <ul className={css.shelf}>{valikoFilms.map(film => <li key={film}>
      <button type="button" className={css.card} aria-label={title(film) + " — ვიდეოს ნახვა"} aria-haspopup="dialog"
        onClick={event => { event.currentTarget.focus({ preventScroll: true }); setActive(film); }}>
        <span className={css.poster}>
          <Image src={covers?.[film] || media + "/" + film + "-poster.webp"} width={540} height={960} alt="" unoptimized/>
          <span className={css.play} aria-hidden="true">▶</span>
        </span>
        <span className={css.caption}>{title(film)}</span>
      </button>
    </li>)}</ul>
    {active && <FilmPlayer film={active} title={title(active)} onClose={() => setActive(null)}/>}
  </div>;
}
