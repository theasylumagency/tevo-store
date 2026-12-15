"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { VoiceSearch } from "../../../components/VoiceSearch";
import type { ComparisonRow } from "../../../lib/choices/comparison";
import type { ChoiceProduct } from "../../../lib/choices/types";
import { scrubPhrase } from "../../../lib/analytics/search-sample";
import { comparisonQuestions, readComparison } from "./comparison";
import { forget, remember, useGeneration, useVisit } from "./memory";
import { opening, type Answer, type PageProduct } from "./visit";
import { VisualChoices } from "./VisualChoices";
import css from "./comparison.module.css";

type Props = { products: ChoiceProduct[]; rows: ComparisonRow[] };

export default function ValikoComparison({ products, rows }: Props) {
  if (products.length < 2 || !rows.length) return null;
  return <Valiko comparison={{ products, rows }} />;
}

type PanelProps = { product?: PageProduct; comparison?: Props };
export function Valiko(props: PanelProps) {
  const version = useGeneration();
  return <VisitPanel key={version} {...props}/>;
}

function VisitPanel({ product, comparison }: PanelProps) {
  const id = useId();
  const visit = useVisit();
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState("");
  const [priority, setPriority] = useState("");
  const [reply, setReply] = useState<Answer | null>(null);
  const [pending, setPending] = useState(false);
  const [voice, setVoice] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const context = useRef<HTMLDivElement | null>(null);
  const form = useRef<HTMLFormElement | null>(null);
  const { products, rows } = comparison ?? { products: [], rows: [] };
  const examples = comparison ? comparisonQuestions(products, rows) : [];
  const reading = readComparison(question, products, rows, priority);
  const location = comparison ? "comparison" : product ? "product" : "home";
  const ids = product ? [product.id] : products.map(p => p.id);
  const scope = location + " " + ids.join(",");
  const line = reply?.text || opening(product, visit);
  const busy = pending || voice;
  const visuals = reply?.visuals;
  useEffect(() => {
    if (!visuals?.length || !context.current || !form.current) return;
    const box = context.current.getBoundingClientRect();
    const controls = form.current.getBoundingClientRect();
    // A reply can arrive after the visitor has scrolled away. Leave them there.
    if (box.top >= window.innerHeight || controls.bottom < 0) return;
    if (controls.bottom > window.innerHeight || box.top < 0) {
      context.current.scrollIntoView({
        block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    }
  }, [visuals]);
  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
    setPending(false);
  }, []);

  function clear() {
    active.current?.abort();
    active.current = null;
    setPending(false);
    setDraft("");
    setError("");
    setReply(null);
    setQuestion("");
    setPriority("");
    forget();
  }

  async function ask(input: string) {
    const text = input.trim();
    if (!text || busy || active.current) return;
    setError("");
    const previous = reading ? [reading.title, reading.note].join(". ") : comparison ? reply?.text || "" : line;
    // Existing table shortcuts remain local. A new free-form question can
    // refer back to the current reading, including the chosen priority.
    if (comparison && (examples.includes(text) || /^(წონა|ფასი|რომელი უფრო მსუბუქია|სიმძლავრე|რომელს მირჩევ)[?!. ]*$/.test(text))) {
      const result = readComparison(text, products, rows);
      setPriority("");
      setQuestion(text);
      setDraft(text);
      setReply(null);
      if (result) remember({ scope, user: text, answer: result.title + ". " + result.note });
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    try {
      const response = await fetch("/api/storefront/valiko", {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(24000)]),
        body: JSON.stringify({ ids, question: scrubPhrase(text), history: visit, previous: scrubPhrase(previous),
          shown: visuals?.map(item => item.id) }),
      });
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (response.status === 429) { setError("ცოტა ხანში სცადე. შენი ტექსტი აქ დარჩება."); return; }
        throw new Error("unavailable");
      }
      const answer: Answer = await response.json();
      if (controller.signal.aborted) return;
      setQuestion("");
      setPriority("");
      setReply(answer);
      remember({ scope, user: text, answer: answer.text });
      if (!answer.limited) setDraft("");
    } catch {
      if (!controller.signal.aborted) setError("პასუხი ვერ მივიღეთ. შეგიძლია ისევ სცადო.");
    } finally {
      if (active.current === controller) { active.current = null; setPending(false); }
    }
  }

  return <section data-valiko-comparison={comparison ? "" : undefined} data-valiko={location} className={css.section} aria-labelledby={id}>
    <div className={css.print} data-visuals={visuals?.length || undefined}>
      <div className={css.content}>
        {comparison
          ? <h2 id={id} className={css.title}>ვალიკოს თვალით<span>.</span></h2>
          : <h2 id={id} className={css.signature}>ვალიკო <span>· RODO-ს AI ამბასადორი</span></h2>}
        <div ref={context} className={css.context} aria-live="polite" aria-atomic="true">
          {(!comparison || reply) && <p className={reply ? css.answer : css.opener}>{line}</p>}
          {!!visuals?.length && <VisualChoices items={visuals} busy={busy} choose={label=>void ask(label)} />}
          {reply && reply.links.map(link =>
            <Link className={css.browse} key={link.href} href={link.href}>{link.label} <span aria-hidden="true">→</span></Link>)}
        </div>
        <form ref={form} className={css.form} autoComplete="off" onSubmit={event => {
          event.preventDefault();
          void ask(draft);
        }}>
          <input className={css.question} type="text" value={draft} maxLength={240} readOnly={busy}
            aria-label={comparison ? "კითხვა ვალიკოს შერჩეულ მოდელებზე" : "პასუხი ან კითხვა ვალიკოს"}
            placeholder={comparison ? "შენი კითხვა მოდელებზე" : "პასუხი ან კითხვა"}
            onFocus={event => { if (question && draft === question) event.target.select(); }}
            onChange={event => setDraft(event.target.value)} />
          {!pending && <VoiceSearch valiko onBusy={setVoice} onText={text => setDraft(text)} />}
          <button className={css.submit} type="submit" disabled={busy || !draft.trim()}>
            {pending ? "ერთი წუთით…" : comparison ? "შევადაროთ" : "გაგრძელება"}
          </button>
        </form>
        <div role="status" className={css.notice}>{error}</div>
        {!!examples.length && <div className={css.examples}>
          {examples.map(text => <button key={text} type="button" disabled={busy} onClick={() => void ask(text)}>{text}</button>)}
        </div>}
        {!reading && !voice && (visit.length > 0 || pending || error || reply) &&
          <button className={css.reset} type="button" onClick={clear}>საუბრის გასუფთავება</button>}
      </div>
    </div>
    <div aria-live="polite">
      {reading && <div className={css.reading} data-valiko-reading>
        <div className={css.comment}>
          {!!reading.priorities?.length && <label className={css.priority}>
            ჩემთვის გადამწყვეტია
            <select value={reading.recommendedId ? priority : ""} onChange={e => setPriority(e.target.value)}>
              <option value="">ჯერ არ ამირჩევია</option>
              {reading.priorities.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>}
          <div aria-atomic="true">
            <h3>{reading.title}</h3>
            <p>{reading.note}</p>
          </div>
          <button type="button" className={css.clear} onClick={clear}>გასუფთავება</button>
        </div>
        {reading.facts.length > 0 && <div className={css.facts}>
          {products.map((product, index) => <div key={product.id} className={css.product}>
            <h4>{product.name}</h4>
            <dl>{reading.facts.map(row => <div className={css.metric} key={row.key}>
              <dt>{row.label}</dt><dd>{row.values[index] ?? "დასაზუსტებელია"}</dd>
            </div>)}</dl>
          </div>)}
        </div>}
      </div>}
    </div>
  </section>;
}
