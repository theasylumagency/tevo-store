"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";

/** A direct fragment visit can arrive before React reveals the streamed homepage. */
export function RodoCatalogSection(props: ComponentPropsWithoutRef<"section">) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (location.hash !== "#catalog") return;
    const frame = requestAnimationFrame(() => {
      const section = ref.current;
      if (location.hash !== "#catalog" || !section?.getClientRects().length) return;
      const top = section.getBoundingClientRect().top;
      if (top < 0 || top >= window.innerHeight) section.scrollIntoView({ behavior: "instant" });
      if (document.activeElement === document.body) section.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return <section {...props} ref={ref} tabIndex={-1}/>;
}
