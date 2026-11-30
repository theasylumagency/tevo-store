"use client";

import { useEffect } from "react";
import { recordResults, searchOutcome } from "@/lib/analytics/search-client";

export function SearchObservation({ query, method, count, shown }: { query: string; method: string; count: number; shown: string[] }) {
  useEffect(() => {
    function record() {
      if (document.visibilityState === "visible" && location.pathname === "/search" && new URLSearchParams(location.search).get("q")?.trim() === query) recordResults(query, method, count, shown);
    }
    record();
    document.addEventListener("visibilitychange", record);
    window.addEventListener("repeat-search", record);
    function click(e: MouseEvent) {
      const link = e.target instanceof Element && e.target.closest('a[href^="/p/"]');
      const id = link && link.closest<HTMLElement>("[data-search-product]")?.dataset.searchProduct;
      if (id) searchOutcome("opened", id);
    }
    document.addEventListener("click", click, true);
    return () => {
      document.removeEventListener("visibilitychange", record);
      window.removeEventListener("repeat-search", record);
      document.removeEventListener("click", click, true);
    };
  }, [query, method, count, shown]);
  return null;
}
