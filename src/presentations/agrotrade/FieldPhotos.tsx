"use client";

import { useEffect, useRef, useState } from "react";
import type { catalogPage } from "./catalog";
import { regionPhotos } from "./regionPhotos";
import css from "./store.module.css";

type Page = ReturnType<typeof catalogPage>;
type Scene = NonNullable<Page["scene"]>;
const mobile = "(max-width: 875px)";

// The outgoing layer stays visible until the selected photo decodes. Let the
// browser cache visited scenes, without speculatively downloading the entire set.
type LayerProps = {
  scene: Scene;
  layer: "back" | "front" | "incoming";
  onReady: (scene: Scene) => void;
};

function Photo({ scene, layer, onReady }: LayerProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [source, setSource] = useState<"auto" | "desktop" | "mobile" | "failed">("auto");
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
        if (source === "auto") {
          setSource(url.endsWith(urls.mobile) ? "desktop" : "mobile");
          return;
        }
        // Keep the selected catalogue and its links usable even if both renditions fail.
        setSource("failed");
        onReady(scene);
        return;
      }
      if (disposed || url !== img.currentSrc) return;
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
  }, [layer, onReady, scene, source, urls]);

  if (source === "failed") return null;
  return <picture>
    {source === "auto" && <source media={mobile} srcSet={urls.mobile}/>}
    <img key={source} ref={ref} src={source === "mobile" ? urls.mobile : urls.desktop}
      width={1536} height={1024} loading="eager" fetchPriority="high" decoding="async"
      alt={layer === "back" ? "" : scene.caption} className={css.scene} data-layer={layer}
      style={{ objectPosition: scene.focus + " 37%" }}/>
  </picture>;
}

export function FieldPhotos({ scene }: { scene: Scene }) {
  const [base, setBase] = useState(scene);
  const switching = base.file !== scene.file;
  const props = { onReady: setBase };
  return <>
    {switching && <Photo key={base.file} scene={base} layer="back" {...props}/>}
    <Photo key={scene.file} scene={scene} layer={switching ? "incoming" : "front"} {...props}/>
  </>;
}
