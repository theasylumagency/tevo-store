"use client";

import { useId, useState } from "react";
import type { ComparisonRow } from "../../../lib/choices/comparison";
import type { ChoiceProduct } from "../../../lib/choices/types";
import { comparisonQuestions, readComparison } from "./comparison";
import css from "./comparison.module.css";

type Props = { products: ChoiceProduct[]; rows: ComparisonRow[] };

/** Keep one unsent draft and one reading inside the current selection.
 * The parent stays mounted during a catalogue refresh; the answer always uses fresh rows. */
export default function ValikoComparison({ products, rows }: Props) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [question, setQuestion] = useState("");
  const [priority, setPriority] = useState("");
  if (products.length < 2 || !rows.length) return null;
  const reading = readComparison(question, products, rows, priority);
  function ask(text: string) {
    setPriority("");
    setDraft(text);
    setQuestion(text.trim());
  }

  return <section data-valiko-comparison className={css.section} aria-labelledby={id}>
    <div className={css.print}>
      <div className={css.content}>
        <h2 id={id} className={css.title}>ვალიკოს თვალით<span>.</span></h2>
        <form className={css.form} autoComplete="off" onSubmit={event => {
          event.preventDefault();
          ask(draft);
        }}>
          <input className={css.question} type="text" value={draft} maxLength={240}
            aria-label="კითხვა ვალიკოს შერჩეულ მოდელებზე" placeholder="შენი კითხვა მოდელებზე"
            onChange={event => { setDraft(event.target.value); setQuestion(""); }} />
          <button className={css.submit} type="submit" disabled={!draft.trim()}>შევადაროთ</button>
        </form>
        <div className={css.examples}>
          {comparisonQuestions(products, rows).map(text =>
            <button key={text} type="button" onClick={() => ask(text)}>{text}</button>)}
        </div>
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
          <button type="button" className={css.clear} onClick={() => ask("")}>გასუფთავება</button>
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
