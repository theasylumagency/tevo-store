"use client";

import { useActionState, useState } from "react";
import { saveDraftAction } from "@/app/actions/catalog";
import type { PriceRule, ProductEdits } from "@/lib/catalog/publication";
import type { Product } from "@/lib/catalog/types";
import { field, button, primary } from "./styles";

export function RuleFields({ rule, inheritLabel }: { rule?: PriceRule | null; inheritLabel: string }) {
  const [kind, setKind] = useState(rule?.kind ?? "inherit");
  return <div className="flex flex-wrap items-end gap-3">
    <label className="block flex-1 text-sm">ფასის წესი
      <select name="kind" value={kind} onChange={e => setKind(e.target.value)} className={field}>
        <option value="inherit">{inheritLabel}</option><option value="percent">პროცენტული დანამატი</option>
        <option value="fixed">ფიქსირებული დანამატი</option>
      </select>
    </label>
    {kind !== "inherit" && <label className="block text-sm">დანამატი ({kind === "percent" ? "%" : "₾"})
      <input name="amount" required inputMode="decimal" defaultValue={rule ? rule.amount / 100 : ""} className={field} />
    </label>}
  </div>;
}

const labels = { name: "სათაური", subtitle: "ქვესათაური", description: "აღწერა", features: "ძირითადი მახასიათებლები" };
type Copy = Pick<Product, keyof typeof labels>;
const entries = Object.keys(labels) as (keyof Copy)[];
const display = (v: string | string[] | null | undefined) => Array.isArray(v) ? v.join("\n") : v ?? "";

function CopyField({ name, source, published, edits }: { name: keyof Copy; source: Copy; published: Copy; edits: ProductEdits }) {
  const [custom, setCustom] = useState(name in edits);
  const fromSource = display(source[name]);
  const live = display(published[name]);
  return <fieldset className="copy-field" data-custom={custom ? "" : undefined}>
    <div className="copy-field-head">
      <legend>{labels[name]}</legend>
      <span className="copy-origin">{custom ? "მაღაზიის ტექსტი" : "წყაროდან"}</span>
      <label className="copy-switch"><input type="checkbox" name={"override-" + name}
        checked={custom} onChange={e => setCustom(e.target.checked)} /><span>საკუთარი ტექსტი</span></label>
    </div>
    {custom ? <>
      <textarea name={name} aria-label={labels[name]} rows={name === "description" ? 8 : name === "features" ? 4 : 2}
        required={name === "name"} className={field} defaultValue={display(name in edits ? edits[name] : source[name])} />
      {name === "features" && <p className="text-sm text-ink-2">თითო მახასიათებელი ცალკე ხაზზე.</p>}
      <details><summary className="text-sm text-ink-2">წყაროს ტექსტი შესადარებლად</summary>
        <p className="copy-text">{fromSource || "—"}</p></details>
    </> : <p className="copy-text">{fromSource || <span className="text-ink-2">წყაროში ცარიელია</span>}</p>}
    {live !== (custom ? display(name in edits ? edits[name] : source[name]) : fromSource) && <details>
      <summary className="text-sm text-ink-2">საიტზე ახლა ასე ჩანს</summary><p className="copy-text">{live || "—"}</p></details>}
  </fieldset>;
}

export function EditForm({ id, token, source, published, edits }: {
  id: string; token: string; source: Copy; published: Copy; edits: ProductEdits;
}) {
  const [error, action, pending] = useActionState(saveDraftAction, null);
  return <form action={action} className="editor-form">
    <input type="hidden" name="id" value={id}/><input type="hidden" name="token" value={token}/>
    <section className="editor-card">
      <h2>ტექსტი</h2>
      <p className="editor-hint">„საკუთარი ტექსტი“ ჩართე იმ ველზე, რომელიც მაღაზიამ თავისებურად უნდა თქვას. დანარჩენი წყაროს მიჰყვება და იქ ცვლილებისას თავისით განახლდება.</p>
      {entries.map(name => <CopyField key={name} name={name} source={source} published={published} edits={edits} />)}
    </section>
    <section className="editor-card">
      <h2>ფასი</h2>
      <RuleFields rule={edits.rule} inheritLabel="მაღაზიის საერთო წესით" />
    </section>
    {error && <p role="alert" className="desk-alert">{error}</p>}
    <div className="editor-actions">
      <span>გამოქვეყნებამდე საიტზე არ ჩანს.</span>
      <button disabled={pending} className={button}>მონახაზის შენახვა</button>
      <button disabled={pending} name="intent" value="preview" className={primary}>შენახვა და წინასწარი ნახვა</button>
    </div>
  </form>;
}
