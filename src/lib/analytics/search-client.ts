"use client";

import { analyticsAllowed } from "./client";
import { scrubPhrase, searchOrigin, type SearchOutcome, type ModelMiss } from "./search-sample";
import { SEARCH_VERSION } from "../catalog/search-intent";

const endpoint = "/api/storefront/search-samples";
interface Attempt {
  id: string; query: string; dictated: string; context: string[]; origin: ReturnType<typeof searchOrigin>;
  started: number; modelMiss?: ModelMiss; recorded?: Promise<boolean>;
}
let attempt: Attempt | undefined;

function post(data: object) {
  if (!analyticsAllowed()) return Promise.resolve(false);
  return fetch(endpoint, { method: "POST", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) })
    .then(r => r.ok).catch(() => false);
}
export function screenProducts() {
  return [...new Set(Array.from(document.querySelectorAll<HTMLElement>("main [data-search-product]"))
    .filter(el => el.getClientRects().length).map(el => el.dataset.searchProduct!))].slice(0, 250);
}
export function onVoiceResults() {
  return Boolean(attempt?.dictated && location.pathname === "/search"
    && new URLSearchParams(location.search).get("q") === attempt.query);
}
export function searchOutcome(value: SearchOutcome, detail = "") {
  const previous = attempt;
  if (previous?.recorded && analyticsAllowed()) {
    void previous.recorded.then(ok => ok && post({ action: "outcome", id: previous.id,
      outcome: value, detail: scrubPhrase(detail) }));
  }
}
export function beginSearch(query: string, dictated: string, context: string[], started = performance.now(), submitted = true, modelMiss?: ModelMiss) {
  if (!analyticsAllowed() || !crypto.randomUUID) { attempt = undefined; return; }
  if (submitted && location.pathname === "/search" && attempt?.query !== query) searchOutcome("reformulated", query);
  attempt = { id: crypto.randomUUID(), query, dictated, context: context.slice(0, 250),
    origin: searchOrigin(location.pathname), modelMiss, started };
}
export function recordResults(query: string, method: string, count: number, shown: string[]) {
  if (!analyticsAllowed()) { attempt = undefined; return; }
  if (attempt?.query !== query) beginSearch(query, "", [], performance.now(), false);
  if (!attempt || attempt.recorded) return;
  const a = attempt;
  a.recorded = post({ action: "record", id: a.id, version: SEARCH_VERSION, source: a.dictated ? "voice" : "text",
    phrase: scrubPhrase(query), dictated: a.dictated && a.dictated !== query ? scrubPhrase(a.dictated) : "",
    method: method === "empty" && a.modelMiss ? a.modelMiss : method, count, shown: shown.slice(0, 12), origin: a.origin, context: a.context,
    elapsed: Math.min(60000, Math.max(0, Math.round(performance.now() - a.started))) });
}
