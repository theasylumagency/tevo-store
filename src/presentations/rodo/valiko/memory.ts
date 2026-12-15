"use client";

import { useSyncExternalStore } from "react";
import { cleanTurn, lifetime, maxTurns, readVisit, type Turn } from "./visit";

const key = "rodo:valiko:v1";
const empty: Turn[] = [];
const listeners = new Set<() => void>();
let generation = 0;
let current: Turn[] | undefined;
let expiration: number | undefined;
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function load() {
  if (current) return current;
  let data: string | null = null;
  try { data = sessionStorage.getItem(key); } catch { /* Memory only. */ }
  current = readVisit(data, Date.now());
  if (current.length && data) expiration = window.setTimeout(forget, Math.max(0, JSON.parse(data).time + lifetime - Date.now()));
  else if (data) { try { sessionStorage.removeItem(key); } catch { /* Blocked. */ } }
  return current;
}
function update(turns: Turn[]) {
  current = turns;
  window.clearTimeout(expiration);
  if (turns.length) expiration = window.setTimeout(forget, lifetime);
  try {
    if (turns.length) sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), turns }));
    else sessionStorage.removeItem(key);
  } catch { /* Storage may be disabled. */ }
  listeners.forEach(fn => fn());
}
export function useGeneration() {
  return useSyncExternalStore(subscribe, () => generation, () => 0);
}
export function forget() { generation++; update(empty); }
export function remember(turn: Turn) {
  const next = cleanTurn(turn);
  if (next) update([...load(), next].slice(-maxTurns));
}
export function useVisit() {
  return useSyncExternalStore(subscribe, load, () => empty);
}
