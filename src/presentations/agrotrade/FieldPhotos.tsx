"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { catalogPage } from "./catalog";
import { regionPhotos } from "./regionPhotos";
import css from "./store.module.css";

type Page = ReturnType<typeof catalogPage>;
type Scene = NonNullable<Page["scene"]>;
const mobile = "(max-width: 875px)";

// Wait for the first visible photo, then warm at most two images at low priority.
function useWarmPhotos(pages: Page[], first?: Scene["file"]) {
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!first || connection?.saveData) return;
    const viewport = matchMedia(mobile);
    let generation = 0;
    function warm() {
      const batch = ++generation;
      const size = viewport.matches ? "mobile" : "desktop";
      const queue = pages.flatMap(({ scene }) =>
        scene && scene.file !== first ? [regionPhotos[scene.file][size]] : []);
      async function next() {
        while (batch === generation && queue.length) {
          const image = new Image();
          image.fetchPriority = "low";
          image.src = queue.shift()!;
          // A failed speculative request must not prevent loading the remaining scenes.
          await image.decode().catch(() => {});
        }
      }
      void next();
      void next();
    }
    warm();
    viewport.addEventListener("change", warm);
    return () => {
      generation++;
      viewport.removeEventListener("change", warm);
    };
  }, [first, pages]);
}

type LayerProps = {
  scene: Scene;
  layer: "back" | "front" | "incoming";
  onReady: (scene: Scene) => void;
  onFirst: (file: Scene["file"]) => void;
};

function Photo({ scene, layer, onReady, onFirst }: LayerProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [source, setSource] = useState<"auto" | "desktop" | "failed">("auto");
  const urls = regionPhotos[scene.file];

  useEffect(() => {
    const image = ref.current;
    if (!image || layer === "back") return;
    let disposed = false;
    let fade: Animation | undefined;
    let decoding: string | undefined;
    async function reveal(img: HTMLImageElement) {
      const url = img.currentSrc;
      // A memory-cache hit can report both complete and a queued load event.
      if (decoding === url) return;
      decoding = url;
      try {
        await img.decode();
      } catch {
        if (disposed || url !== img.currentSrc) return;
        if (source === "auto" && url.endsWith(urls.mobile)) {
          setSource("desktop");
          return;
        }
        // Keep the selected catalogue and its links usable even if both renditions fail.
        setSource("failed");
        onFirst(scene.file);
        onReady(scene);
        return;
      }
      if (disposed || url !== img.currentSrc) return;
      onFirst(scene.file);
      if (layer !== "incoming") return;
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches && img.animate) {
        fade = img.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out", fill: "forwards" });
        await fade.finished.catch(() => {});
      }
      if (!disposed) onReady(scene);
    }
    const load = () => void reveal(image);
    // Also handle cached images that finished before React hydrated.
    if (image.complete && image.currentSrc) load();
    image.addEventListener("load", load);
    image.addEventListener("error", load);
    return () => {
      disposed = true;
      fade?.cancel();
      image.removeEventListener("load", load);
      image.removeEventListener("error", load);
    };
  }, [layer, onFirst, onReady, scene, source, urls]);

  if (source === "failed") return null;
  return <picture>
    {source === "auto" && <source media={mobile} srcSet={urls.mobile}/>}
    <img ref={ref} src={urls.desktop} width={1536} height={1024} fetchPriority="high" decoding="async"
      aria-hidden={layer === "back" || undefined} alt={layer === "back" ? "" : scene.caption} className={css.scene} data-layer={layer}
      style={{ objectPosition: scene.focus + " 37%" }}/>
  </picture>;
}

export function FieldPhotos({ scene, pages }: { scene: Scene; pages: Page[] }) {
  const [base, setBase] = useState(scene);
  const [first, setFirst] = useState<Scene["file"]>();
  useWarmPhotos(pages, first);
  const rememberFirst = useCallback((file: Scene["file"]) => setFirst(current => current ?? file), []);
  const switching = base.file !== scene.file;
  const props = { onReady: setBase, onFirst: rememberFirst };
  return <>
    {switching && <Photo key={base.file} scene={base} layer="back" {...props}/>}
    <Photo key={scene.file} scene={scene} layer={switching ? "incoming" : "front"} {...props}/>
  </>;
}
