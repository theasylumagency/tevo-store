"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-evaluate a scheduled badge even if the tab stayed open or slept overnight. */
export function BadgeRefresh({ boundary }: { boundary: number }) {
  const router = useRouter();
  useEffect(() => {
    let timer: number, refreshed = false;
    function check() {
      window.clearTimeout(timer);
      if (refreshed) return;
      const wait = boundary - Date.now();
      if (wait <= 0) { refreshed = true; router.refresh(); }
      else timer = window.setTimeout(check, Math.min(wait + 100, 2147483647));
    }
    check();
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [boundary, router]);
  return null;
}
