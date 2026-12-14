"use client";

import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { reportDecisionEvent } from "@/lib/analytics/client";
import { isModelMiss, type ModelMiss } from "@/lib/analytics/search-sample";
import { describesPlot, partsQuery, workGuide } from "@/lib/catalog/agrotrade-search";
import { useCatalogPanel } from "./decisions/CatalogPanelProvider";
import { VoiceSearch } from "./VoiceSearch";
import { beginSearch, recordResults, screenProducts, searchOutcome } from "@/lib/analytics/search-client";
import { AGROTRADE_INTENT_TIMEOUT_MS, canAskModel, isIntent, MAX_QUERY } from "@/lib/catalog/search-intent";
import type { StorefrontPresentation } from "@/config/presentation";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { searchCatalog, type CatalogSearchIndex, type SearchDocument } from "@/lib/catalog/search";
import { formatNumber } from "@/lib/money";
import { navigationText as text } from "@/i18n/navigation";
import { ChevronIcon, CloseIcon, PackageIcon, SearchIcon } from "./StoreIcons";
import labHomeSearch from "@/presentations/asylum-lab/search.module.css";
import rodoHomeSearch from "@/presentations/rodo/search.module.css";

const fieldClass = "h-12 min-w-0 flex-1 bg-transparent py-3 pl-11 pr-2 text-base text-ink outline-none placeholder:text-ink-2/80 lg:h-[52px]";
const shellClass = "flex items-center rounded-xl border border-line bg-bg transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15";
const searchHref = (query: string, exact = false) => `/search?${new URLSearchParams({ q: query, ...(exact ? { exact: "1" } : {}) }).toString()}`;

type SearchAppearance = "header" | "home" | "rodo-home";
const searchStyles = (appearance: SearchAppearance) => appearance === "rodo-home" ? rodoHomeSearch : labHomeSearch;
type SearchBoxProps = { index: CatalogSearchIndex; appearance?: SearchAppearance; inputId?: string; storefront?: StorefrontPresentation };
const placeholder = (appearance: SearchAppearance, agrotrade = false) => agrotrade ? "მოდელი ან სამუშაო" : appearance === "rodo-home" ? "მოდელი, კოდი, ნაწილი ან სამუშაო" : appearance === "home" ? "დაწერე ან გვითხარი, რასაც ეძებ…" : text.searchPlaceholder;

export function SearchBox(props: SearchBoxProps) {
  return <Suspense fallback={<SearchBoxFallback inputId={props.inputId} appearance={props.appearance} storefront={props.storefront} />}><SearchBoxWithLocation {...props} /></Suspense>;
}

function SearchBoxWithLocation(props: SearchBoxProps) {
  const params = useSearchParams();
  const pathname = usePathname();
  const initialQuery = pathname === "/search" ? params.get("q") ?? "" : "";
  const initialExact = pathname === "/search" && params.get("exact") === "1";
  return <SearchBoxControl key={`${pathname}:${initialQuery}:${initialExact}`} {...props} initialQuery={initialQuery} initialExact={initialExact} />;
}

export function SearchBoxFallback({ appearance = "header", inputId, storefront }: Pick<SearchBoxProps, "appearance" | "inputId" | "storefront"> = {}) {
  return (
    <form action="/search" method="get" role="search" className={"relative w-full" + (appearance !== "header" ? " " + searchStyles(appearance).form : "")} aria-label={text.search}>
      <div className={appearance !== "header" ? searchStyles(appearance).shell : shellClass}>
        <span className="pointer-events-none absolute left-3.5 text-ink-2"><SearchIcon /></span>
        <input id={inputId} type="search" name="q" maxLength={MAX_QUERY} aria-label={text.search} placeholder={placeholder(appearance, storefront === "agrotrade")} className={fieldClass} />
        <button type="submit" className="mr-1 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink">{text.search}</button>
      </div>
    </form>
  );
}

type Suggestion = {
  key: string;
  href: string;
  label: string;
  kind: "category" | "product" | "all";
  picker?: "equipment" | "work";
  code?: string;
  item?: SearchDocument;
  count?: number;
};

function SearchBoxControl({ index, initialQuery, initialExact, appearance = "header", inputId, storefront }: SearchBoxProps & { initialQuery: string; initialExact: boolean }) {
  const agrotrade = storefront === "agrotrade";
  const panel = useCatalogPanel();
  const [value, setValue] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [retry, setRetry] = useState<"voice" | "text" | null>(null);
  const resolvingRequest = useRef<AbortController | null>(null);
  const cancelIntent = () => { resolvingRequest.current?.abort(); resolvingRequest.current = null; setResolving(false); setRetry(null); };
  const voiceState = useCallback((busy: boolean) => {
    if (busy) { resolvingRequest.current?.abort(); resolvingRequest.current = null; setResolving(false); setOpen(false); setRetry(null); }
    setVoiceBusy(busy);
  }, []);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const id = useId();
  const query = value.trim();
  const exact = initialExact && query === initialQuery.trim();
  const result = useMemo(() => searchCatalog(index, query, { limit: 5, exact, agrotrade }), [index, query, exact, agrotrade]);
  const suggestions = useMemo<Suggestion[]>(() => {
    const parts = agrotrade && !exact ? partsQuery(query) : undefined;
    const guide = agrotrade && !exact ? workGuide(result.intent, result.types.length === 1 ? result.types[0].id : undefined) : undefined;
    const shortcuts: Suggestion[] = [];
    if (agrotrade && !exact) {
      if ((!query || (!guide && describesPlot(query))) && index.types.some(type => type.id === "MOTOBLOCK")) {
        shortcuts.push({key:"plot",href:"/choose/plot",label:"აღწერე ნაკვეთი და შეარჩიე მოტობლოკი",kind:"category"});
      }
      if (parts || result.intent === "parts" || !query) {
        shortcuts.push({key:"parts",href:"/choose/parts", label: parts?.model ? "ნაწილები მოდელის მიხედვით · " + parts.model : "იპოვე ნაწილი მოდელის მიხედვით",kind:"category",picker:"equipment",code:parts?.model});
      } else if (guide && result.total) {
        shortcuts.push({key:"guide",...guide, kind:"category"});
      }
      if (!query || (!result.total && !parts)) {
        shortcuts.push({key:"work",href:"/choose",label:"აირჩიე სამუშაო",kind:"category",picker:"work"});
      }
    }
    if (!query) {
      if (shortcuts.length) return shortcuts;
      const preferred = ["MOTOBLOCK", "SPRAYER", "WATER_PUMP", "SPARE_PART"];
      return preferred.flatMap((id) => {
        const type = index.types.find((item) => item.id === id);
        return type ? [{ key: `type:${type.id}`, href: type.href, label: type.label, kind: "category" as const, count: type.count }] : [];
      });
    }
    const taxonomy = result.intent || result.namedType ? [] : [...result.types, ...result.categories].slice(0, 3);
    const guessed = !result.namedType && result.recognized?.brand && !result.recognized.brand.certain ? result.recognized.brand : undefined;
    return [
      ...shortcuts,
      ...(result.namedType?.brand ? [{ key: "possible-brand", href: result.namedType.brand.href,
        label: "შესაძლოა " + result.namedType.brand.label + " იგულისხმე?", kind: "category" as const }] : []),
      ...(guessed ? [{ key: "possible-brand", href: guessed.href, label: "შესაძლოა " + guessed.label + " იგულისხმე?", kind: "category" as const }] : []),
      ...taxonomy.map((item) => ({ key: `category:${item.href}`, href: item.href, label: item.label, kind: "category" as const, count: item.count })),
      ...result.products.map(({ item }) => ({ key: item.id, href: `/p/${item.slug}`, label: item.name, kind: "product" as const, item })),
      { key: "all", href: searchHref(query, exact), label: result.total ? text.allResults : "მოძებნე კატალოგში", kind: "all" as const, count: result.total },
    ];
  }, [index, query, result, exact, agrotrade]);
  const listId = `${id}-suggestions`;
  const activeItem = active >= 0 ? suggestions[active] : undefined;

  // A fragment can arrive while the server-rendered fallback still owns the input.
  useEffect(() => {
    if (!inputId) return;
    const focusQuery = () => {
      if (location.hash === "#" + inputId && inputRef.current?.getClientRects().length) inputRef.current.focus();
    };
    focusQuery();
    window.addEventListener("hashchange", focusQuery);
    return () => window.removeEventListener("hashchange", focusQuery);
  }, [inputId]);

  // Preserve the query when Activity caches a route, but close transient UI.
  useLayoutEffect(() => {
    return () => {
      cancelIntent();
      setOpen(false);
      setActive(-1);
    };
  }, []);

  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, open, id]);

  function recordNavigation(kind: "all" | "product" | "category") {
    if (!query) return;
    if (kind === "product") void reportDecisionEvent("search_suggestion_product");
    else if (kind === "category") void reportDecisionEvent("search_suggestion_category");
    else if (initialQuery.trim() && query !== initialQuery.trim()) void reportDecisionEvent("search_reformulated");
  }

  async function openPlot(phrase: string) {
    cancelIntent();
    const controller = new AbortController();
    resolvingRequest.current = controller;
    let href = "/choose/plot";
    try {
      const { plotFromSearch } = await import("@/presentations/agrotrade/search-plot");
      href = plotFromSearch(phrase);
    } catch { /* The picker can still be opened without prefilled answers. */ }
    if (controller.signal.aborted) return;
    resolvingRequest.current = null;
    router.push(href);
  }

  async function showResults(voice?: { phrase: string; started: number }) {
    const query = voice?.phrase ?? value.trim();
    if (!query || (!voice && voiceBusy) || resolvingRequest.current) return;
    setRetry(null);
    const started = voice?.started ?? performance.now();
    const exact = !voice && initialExact && query === initialQuery.trim();
    const submitted = voice ? searchCatalog(index, query, { limit: 5, agrotrade }) : result;
    const equipment = agrotrade && !exact ? partsQuery(query) : undefined;
    if (panel && equipment?.model && !submitted.total) {
      panel.openPanel("equipment", undefined, undefined, undefined, equipment.model);
      void reportDecisionEvent("mega_equipment");
      return;
    }
    if (agrotrade && !exact && describesPlot(query) && !submitted.intent && !submitted.total &&
        index.types.some(t => t.id === "MOTOBLOCK")) {
      return openPlot(query);
    }
    const context = screenProducts();
    const params = new URLSearchParams({ q: query });
    if (exact) params.set("exact", "1");
    let meaning = submitted.intent;
    let modelMiss: ModelMiss | undefined;
    if (!exact && !meaning && !submitted.total && canAskModel(query)) {
      modelMiss = "empty/unavailable";
      const controller = new AbortController();
      resolvingRequest.current = controller; setResolving(true);
      try {
        const response = await fetch("/api/storefront/search-intent", { method: "POST", body: query,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(agrotrade ? AGROTRADE_INTENT_TIMEOUT_MS + 2000 : 4000)]), credentials: "omit", referrerPolicy: "no-referrer" });
        if (response.ok) {
          const reply = await response.json();
          if (isIntent(reply.meaning)) { meaning = reply.meaning; params.set("meaning", reply.meaning); modelMiss = undefined; }
          else if (typeof reply.type === "string" || typeof reply.brand === "string") {
            if (typeof reply.type === "string") params.set("guess_type", reply.type);
            if (typeof reply.brand === "string") params.set("guess_brand", reply.brand);
            modelMiss = undefined;
          }
          else if (isModelMiss(reply.reason)) modelMiss = reply.reason;
        }
      } catch { /* Local results remain available. */ }
      if (controller.signal.aborted) return;
      resolvingRequest.current = null; setResolving(false);
      // Keep the transcript available when interpretation fails.
      if (agrotrade && modelMiss === "empty/unavailable") {
        setOpen(false); setActive(-1);
        setRetry(voice ? "voice" : "text");
        return;
      }
    }
    if (meaning === "compare" && context.length) params.set("scope", context.join(","));
    beginSearch(query, voice?.phrase ?? "", context, started, true, modelMiss);
    const href = "/search?" + params;
    if (location.pathname + location.search === href) window.dispatchEvent(new Event("repeat-search"));
    else router.push(href);
  }

  function chooseSuggestion(item: Suggestion) {
    cancelIntent();
    recordNavigation(item.kind);
    setOpen(false); setActive(-1);
    if (item.picker && panel) {
      panel.openPanel(item.picker, undefined, undefined, undefined, item.code);
      void reportDecisionEvent(item.picker === "equipment" ? "mega_equipment" : "mega_work");
      return;
    }
    if (item.kind === "all") { void showResults(); return; }
    if (query) {
      beginSearch(query, "", screenProducts());
      recordResults(query, "suggestion", result.total, result.products.map(p => p.item.id));
      searchOutcome(item.kind === "product" ? "opened" : "category", item.item?.id ?? "");
    }
    if (agrotrade && query && item.href === "/choose/plot") {
      void openPlot(query);
    } else router.push(item.href);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query) {
      setOpen(true);
      inputRef.current?.focus();
      return;
    }
    setOpen(false);
    recordNavigation("all");
    void showResults();
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (!suggestions.length) return;
      setActive((current) => event.key === "ArrowDown"
        ? (current + 1) % suggestions.length
        : (current <= 0 ? suggestions.length - 1 : current - 1));
    } else if (event.key === "Escape") {
      if (open) { event.preventDefault(); event.stopPropagation(); }
      setOpen(false);
      setActive(-1);
    } else if (event.key === "Enter" && open && activeItem) {
      event.preventDefault();
      setOpen(false);
      chooseSuggestion(activeItem);
    }
  }

  return (
    <form
      action="/search" method="get" role="search" aria-label={text.search}
      className={"relative w-full" + (appearance !== "header" ? " " + searchStyles(appearance).form : "")} onSubmit={submit}
      onKeyDown={event => { if (retry && event.key === "Escape") setRetry(null); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setOpen(false); setActive(-1); } }}
    >
      <div className={appearance !== "header" ? searchStyles(appearance).shell : shellClass}>
        <span className="pointer-events-none absolute left-3.5 text-ink-2"><SearchIcon /></span>
        <input
          id={inputId} ref={inputRef} type="search" name="q" role="combobox" aria-label={text.search}
          aria-autocomplete="list" aria-expanded={open} aria-controls={open ? listId : undefined}
          aria-activedescendant={open && activeItem ? `${id}-option-${active}` : undefined}
          autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" maxLength={MAX_QUERY}
          readOnly={voiceBusy} placeholder={placeholder(appearance, agrotrade)} value={value}
          onFocus={() => { setRetry(null); setOpen(true); }} onKeyDown={keyDown}
          onChange={(event) => { cancelIntent(); setValue(event.target.value); setActive(-1); setOpen(true); }}
          className={`${fieldClass} [&::-webkit-search-cancel-button]:appearance-none`}
          data-testid="header-search"
        />
        {value && !voiceBusy && <button type="button" aria-label={text.clearSearch} className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-ink-2 hover:text-ink"
          onClick={() => { cancelIntent(); setValue(""); setActive(-1); setOpen(true); inputRef.current?.focus(); }}><CloseIcon size={18} /></button>}
        <VoiceSearch onBusy={voiceState} onText={(phrase, started) => {
          setValue(phrase); setActive(-1); setOpen(false);
          void showResults({ phrase, started });
        }} />
        <button type="submit" disabled={voiceBusy || resolving} aria-busy={resolving} className="mr-1 flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent/90">{resolving ? "ვეძებთ…" : text.search}</button>
      </div>

      {retry && !open && !voiceBusy && (
        <div className="absolute inset-x-0 top-full z-50 mt-1 rounded-lg border border-line bg-surface p-3 text-sm text-ink shadow-lg">
          <div className="flex items-start gap-2">
            <p role="alert" className="flex-1">ძიება ვერ დასრულდა. ტექსტი ველში დარჩა. სცადე ხელახლა ან აირჩიე სამუშაო.</p>
            <button type="button" aria-label="დახურვა" className="flex h-11 w-11 items-center justify-center" onClick={() => setRetry(null)}><CloseIcon size={18}/></button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            <button type="button" className="min-h-11 bg-accent px-3 font-semibold text-accent-ink"
              onClick={() => void showResults(retry === "voice" ? {phrase: query, started: performance.now()} : undefined)}>ხელახლა ცდა</button>
            <Link href={searchHref(query, true)} className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">მხოლოდ ამ სიტყვებით ძებნა</Link>
            <Link href="/choose" className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">სამუშაოს არჩევა</Link>
          </div>
        </div>
      )}
      {open && !voiceBusy && (
        <div className="absolute inset-x-0 top-[calc(100%+8px)] z-50 max-h-[min(65dvh,580px)] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface shadow-[0_18px_60px_-18px_rgba(29,31,28,0.32)]" data-testid="search-suggestions">
          {!query && <div className="border-b border-line px-4 py-3"><p className="text-sm font-semibold">{agrotrade ? "რა გჭირდება?" : text.startWithCategory}</p><p className="mt-1 text-sm text-ink-2">{agrotrade ? "ჩაწერე მოდელი ან გვითხარი, რა საქმე გაქვს. მაგალითად, „ეზო მაქვს გასათიბი“." : text.searchHint}</p></div>}
          {query && result.correction && <p className="border-b border-line bg-accent-soft/60 px-4 py-3 text-sm text-ink-2">{text.similarResults}: <strong className="font-semibold text-ink">{result.correction}</strong></p>}
          {query && !(agrotrade && partsQuery(query)) && !result.intent && !canAskModel(query) && !result.total && !result.types.length && !result.categories.length && <div className="px-4 py-5"><p className="font-semibold">{text.searchEmpty}</p><p className="mt-1 text-sm leading-relaxed text-ink-2">{text.searchEmptyHint}</p></div>}
          <ul id={listId} role="listbox" aria-label={text.search} className="p-1.5">
            {suggestions.map((suggestion, position) => (
              <li key={suggestion.key} role="presentation">
                {suggestion.kind === "product" && suggestions[position - 1]?.kind !== "product" && <p role="presentation" className="px-3 pb-2 pt-3 text-sm font-semibold text-ink-2">{text.searchProducts}</p>}
                <Link
                  id={`${id}-option-${position}`} href={suggestion.href} role="option" aria-selected={active === position} tabIndex={-1}
                  onPointerMove={() => setActive(position)}
                  onMouseDown={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey) event.preventDefault(); }}
                  onNavigate={(event) => { event.preventDefault(); chooseSuggestion(suggestion); }}
                  className={`flex min-h-12 items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${active === position ? "bg-accent-soft" : "hover:bg-bg"} ${suggestion.kind === "all" ? "mt-1 border-t border-line font-semibold text-accent" : ""}`}
                >
                  {suggestion.kind === "product" && suggestion.item ? <SearchThumbnail item={suggestion.item} /> : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-bg text-ink-2">{suggestion.kind === "all" ? <SearchIcon size={18} /> : <ChevronIcon size={16} />}</span>}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium leading-relaxed">{suggestion.label}</span>
                    {suggestion.item && <span className="mt-0.5 block text-sm text-ink-2">{suggestion.item.price === null ? text.priceUnknown : `${formatNumber(suggestion.item.price)} ₾`}</span>}
                  </span>
                  {suggestion.count !== undefined && <span className="shrink-0 rounded-md bg-bg px-2 py-1 text-sm tabular-nums text-ink-2">{suggestion.count}</span>}
                </Link>
              </li>
            ))}
          </ul>
          <p className="hidden border-t border-line px-4 py-2.5 text-xs text-ink-2 lg:block">{text.keyboardHint}</p>
        </div>
      )}
      <span role="status" className="sr-only">{open && query ? `${result.total} ${text.products}` : ""}</span>
    </form>
  );
}

function SearchThumbnail({ item }: { item: SearchDocument }) {
  const [failed, setFailed] = useState(false);
  return <span className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-white text-ink-2">
    {item.image && !failed ? <Image src={item.image} alt="" width={56} height={56} sizes="56px" className="h-full w-full object-contain p-1" onError={() => setFailed(true)} /> : <PackageIcon size={24} />}
  </span>;
}
