"use client";
import { createContext, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

const none: string[] = [];
const changeEvent = "store-equipment-change";
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(changeEvent, notify);
  return () => { window.removeEventListener("storage", notify); window.removeEventListener(changeEvent, notify); };
}
function read(key: string) {
  try { return localStorage.getItem(key) ?? "[]"; } catch { return "[]"; }
}
function ids(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? [...new Set(value.filter((id): id is string =>
      typeof id === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(id)))].slice(0, 10) : none;
  } catch { return none; }
}
type Equipment = { active: string; saved: string[]; select: (id: string) => void; save: (id: string, add: boolean) => boolean };
const context = createContext<Equipment>({ active: "", saved: none, select: () => {}, save: () => false });
export const useEquipment = () => useContext(context);
export function EquipmentSelection({ storeId, children }: { storeId: string; children: ReactNode }) {
  const [active, select] = useState("");
  const key = "store:equipment:" + storeId;
  const raw = useSyncExternalStore(subscribe, () => read(key), () => "[]");
  const saved = useMemo(() => ids(raw), [raw]);
  function save(id: string, add: boolean) {
    const latest = ids(read(key));
    if (add && !latest.includes(id) && latest.length >= 10) return false;
    const next = add ? [...new Set([...latest, id])] : latest.filter(s => s !== id);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      if (!add && active === id) select("");
      window.dispatchEvent(new Event(changeEvent));
      return true;
    } catch { return false; }
  }
  return <context.Provider value={{ active, saved, select, save }}>{children}</context.Provider>;
}
