"use client";

import { useId, useRef, useState, type TouchEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { Arrow } from "./Brand";
import { FieldPhotos } from "./FieldPhotos";
import type { catalogPage } from "./catalog";
import css from "./store.module.css";

type Page = ReturnType<typeof catalogPage>;

// Simplified national outline from Natural Earth, 1:50m. Points denote regions, never shop addresses.
function Locator({ scene }: { scene: NonNullable<Page["scene"]> }) {
  return <p className={css.place}>
    <svg aria-hidden="true" width="80" height="42" viewBox="0 0 122 64">
      <path stroke="white" strokeWidth="1.8" strokeLinejoin="round" fill="rgba(3,44,29,.28)"
        d="M63 61 63 60 62 60 61 59 60 59 59 59 58 58 57 58 58 57 56 55 53 53 52 52 51 50 49 50 48 50 47 50 46 53 44 53 42 53 41 52 39 52 36 52 34 54 33 53 32 53 30 52 29 52 32 47 33 44 33 43 33 41 31 36 30 30 28 24 27 22 22 20 21 18 17 14 11 13 10 12 5 8 2 6 2 4 3 3 5 2 8 3 11 4 13 3 16 4 19 6 21 7 26 8 28 9 30 11 38 11 39 11 42 10 45 11 47 12 49 12 51 12 53 13 55 14 55 15 57 16 61 18 65 20 66 21 69 22 69 23 68 24 68 25 68 26 70 26 72 26 73 26 75 25 76 24 79 23 82 22 83 22 84 22 85 23 86 25 88 22 89 22 92 23 93 24 94 24 96 27 100 27 102 27 103 28 103 29 103 31 102 34 102 35 103 36 105 37 106 38 107 39 109 40 111 40 112 40 113 41 115 42 116 43 115 43 114 45 113 46 112 46 111 47 111 48 111 49 112 49 113 49 113 52 115 53 117 54 119 56 120 57 120 58 119 60 118 62 116 62 115 62 113 60 111 59 110 60 109 60 107 59 104 59 103 58 103 57 103 56 98 54 95 53 94 54 90 57 87 58 88 59 83 59 81 59 77 59 75 59 74 60 71 60 69 61 66 61 64 61Z"/>
      <circle cx={scene.point[0]} cy={scene.point[1]} r="5.5" fill="var(--yellow)" stroke="#103b28" strokeWidth="1.5"/>
    </svg>
    {scene.place}
  </p>;
}

export function FieldCatalog({ pages, title }: { pages: Page[]; title: string }) {
  const [selection, select] = useState(pages[0]?.id);
  const active = pages.find(page => page.id === selection) ?? pages[0];
  const panelId = useId();
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const { scene, types } = active;

  function turnTo(id: string) {
    select(id);
    const row = strip.current;
    if (!row || row.scrollWidth <= row.clientWidth) return;
    const entry = row.children[pages.findIndex(page => page.id === id)];
    if (!entry) return;
    const box = entry.getBoundingClientRect();
    row.scrollLeft += box.x - row.getBoundingClientRect().x - (row.clientWidth - box.width) / 2;
  }

  function swipe(event: TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start || event.touches.length || !event.changedTouches.length) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < 1.6 * Math.abs(dy)) return;
    swiped.current = true;
    const index = (pages.indexOf(active) + (dx < 0 ? 1 : -1) + pages.length) % pages.length;
    turnTo(pages[index].id);
  }

  return <section id="catalog" className={css.spread} aria-label={title}>
    <div className={css.index}>
      <div className={css.indexTitle}>
        <h2>{title}</h2>
        <Link href="/search">ყველა <Arrow diagonal/></Link>
      </div>
      <div ref={strip} className={css.entries}>
        {pages.map((page, i) => <div className={css.entry} data-selected={page === active} key={page.id}>
          <button type="button" aria-pressed={page === active} aria-controls={panelId} onClick={() => turnTo(page.id)}>
            <span className={css.number} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <span>{page.name}</span>
          </button>
          <Link prefetch={false} href={page.href} aria-label={page.name + " — " + page.count + " პროდუქტი"}>
            <span>{page.count}</span><Arrow diagonal/>
          </Link>
        </div>)}
      </div>
    </div>
    <div className={css.page} id={panelId} aria-live="polite" aria-atomic="true">
      <Link className={css.field} data-region={scene?.file} href={active.href} prefetch={false}
        onPointerDown={() => { swiped.current = false; }}
        onTouchStart={event => {
          swiped.current = false;
          const point = event.touches[0];
          touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={swipe}
        onClick={event => {
          if (swiped.current && event.detail > 0) event.preventDefault();
          swiped.current = false;
        }}>
        {active.photo && <Image key={active.photo} src={"/media/" + active.photo} alt="" fill className={css.scene}
          style={{ zIndex: -2 }} sizes="(max-width: 875px) 100vw, 62vw"/>}
        {scene && <>
          <FieldPhotos scene={scene}/>
          <Locator scene={scene}/>
        </>}
        <div className={css.cover}>
          <h2>{active.name}</h2>
          <span className={css.show}>ყველა პროდუქტი ({active.count}) <Arrow/></span>
        </div>
      </Link>
      {types.length > 0 && <nav className={css.related} key={active.id} aria-label={active.name + " — ქვეკატეგორიები"}>
        {types.map(t => <Link href={t.href} key={t.href} prefetch={false}
          aria-label={t.name + " — " + t.count + " პროდუქტი"}>
          <span>{t.name} <span className={css.typeCount}>({t.count})</span></span><Arrow diagonal/>
        </Link>)}
      </nav>}
    </div>
  </section>;
}
