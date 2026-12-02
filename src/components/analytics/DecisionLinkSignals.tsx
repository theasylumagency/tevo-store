"use client";

import { useEffect } from "react";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { decisionLinkEvent } from "@/lib/analytics/model";

/** Shared by both storefront presentations, never mounted in admin previews. */
export function DecisionLinkSignals() {
  useEffect(() => {
    const handle = (event: MouseEvent) => {
      if (!event.isTrusted || (event.type === "auxclick" ? event.button !== 1 : event.button !== 0)) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href) return;
      const metric = decisionLinkEvent(href, window.location.origin);
      if (metric) void reportDecisionEvent(metric);
    };
    // Capture before link navigation; reportDecisionEvent uses keepalive and
    // respects the existing statistics opt-out, DNT and GPC.
    document.addEventListener("click", handle, true);
    document.addEventListener("auxclick", handle, true);
    return () => {
      document.removeEventListener("click", handle, true);
      document.removeEventListener("auxclick", handle, true);
    };
  }, []);
  return null;
}
