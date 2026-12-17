"use client";

import { useActionState, useState } from "react";
import { defaultSmsText, optionalSmsFields, smsKinds, smsLabels, smsPlaceholders, validSmsTemplate, type SmsKind, type SmsPreferences } from "@/lib/messaging/policy";
import { saveSmsAction, type SmsState } from "./actions";

const optIn = new Set<SmsKind>(["stock", "price", "service", "warranty"]);
const groups = [
  { title: "შეკვეთა და მიწოდება", events: smsKinds.filter(kind => !optIn.has(kind)) },
  { title: "მხოლოდ მომხმარებლის მოთხოვნით", events: smsKinds.filter(kind => optIn.has(kind)) },
];

const fieldLabels: Record<string, string> = {
  number: "შეკვეთის ნომერი",
  payment: "გადახდის ან განვადების დადასტურება",
  amount: "გადახდილი თანხა",
  due: "როდის და რამდენია გადასახდელი მიტანის საფასურის ჩათვლით, სრული წინადადებით",
  next: "შემდეგი ნაბიჯი თვითგატანის ან მიტანის მიხედვით, სრული წინადადებით",
  warehouse: "შერჩეული საწყობის სახელი წერტილით, თუ ცნობილია",
  change: "„ახალი“ მხოლოდ თარიღის შეცვლისას",
  part: "„შეკვეთა“ ან „შეკვეთის ნაწილი“",
  issue: "შეფერხების მიზეზი ან შემდეგი ნაბიჯი",
  date: "დადასტურებული თარიღი",
  link: "შეკვეთის პირადი ბმული",
  product: "პროდუქტის დასახელება",
  price: "ახალი ფასი",
};

function fieldLabel(kind: SmsKind, name: string) {
  if (name === "date" && kind === "transit") return "მიწოდების თარიღს მთელი წინადადებით დავამატებთ, თუ დღე უკვე ცნობილია. სხვა შემთხვევაში ველი ცარიელი დარჩება.";
  if (name === "amount" && kind === "refund") return "დაბრუნებული თანხა";
  if (name === "link" && (kind === "stock" || kind === "price")) return "პროდუქტის ბმული";
  return fieldLabels[name];
}

export function SmsForm({ storeId, initial, revision }: {
  storeId: string; initial: SmsPreferences; revision: string;
}) {
  const [state, action, pending] = useActionState<SmsState, FormData>(saveSmsAction, { revision });
  const [draft, setDraft] = useState(initial);
  const [dirty, setDirty] = useState(false);
  function update(changes: Partial<SmsPreferences>) {
    setDraft({ ...draft, ...changes });
    setDirty(true);
  }

  return (
    <form action={action} onSubmit={() => setDirty(false)} className="space-y-5" data-testid="sms-settings">
      <input type="hidden" name="revision" value={state.revision} />
      <input type="hidden" name="store" value={storeId} />
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <label className="flex cursor-pointer items-center gap-3 rounded-card border border-line bg-surface p-4 font-semibold">
          <input type="checkbox" name="enabled" checked={draft.enabled === true}
            onChange={e => update({ enabled: e.target.checked })} />
          SMS-ის გაგზავნა ამ მაღაზიიდან
        </label>
        <p className="text-sm text-ink-2">მონიშნეთ, როდის მიიღებს მყიდველი SMS-ს. ცვლილებები შენახვის შემდეგ ამოქმედდება.
          გაგზავნის ჩართვისას მხოლოდ ახალი შეკვეთებისა და მოთხოვნების შესახებ გაიგზავნება შეტყობინებები.</p>
        {groups.map(group => (
          <section key={group.title}>
            <h2 className="mb-3 font-semibold">{group.title}</h2>
            <div className="divide-y divide-line rounded-card border border-line bg-surface">
              {group.events.map(kind => {
                const disabled = draft.disabled ?? [];
                const original = defaultSmsText(kind, storeId);
                const value = draft.templates?.[kind] ?? original;
                const valid = validSmsTemplate(kind, value.trim());
                const optional = optionalSmsFields[kind] ?? [];
                const setText = (text: string) => update({ templates: { ...draft.templates, [kind]: text } });
                return (
                  <div key={kind} className="space-y-2 p-4 text-sm">
                    <label className="flex cursor-pointer items-center gap-3 font-semibold">
                      <input type="checkbox" name={`send.${kind}`} checked={!disabled.includes(kind)}
                        onChange={e => update({ disabled: e.target.checked ? disabled.filter(k => k !== kind) : [...disabled, kind] })} />
                      {smsLabels[kind]}
                    </label>
                    <details className="ml-6">
                      <summary className={valid ? "cursor-pointer text-ink-2" : "cursor-pointer text-warn"}>
                        {!valid ? "ტექსტი შესასწორებელია" : value === original ? "ტექსტის შეცვლა" : "შეცვლილი ტექსტი"}
                      </summary>
                      <textarea className="mt-2 block w-full rounded-card border border-line p-3" rows={3}
                        aria-label={smsLabels[kind]} aria-invalid={!valid} name={`text.${kind}`} maxLength={320} value={value}
                        onChange={e => setText(e.target.value)} />
                      {!valid && <p className="text-xs text-warn">შეამოწმეთ სავალდებულო ველები. ნუ გაიმეორებთ ველს და ნუ დაამატებთ სხვა ბმულს ან ახალ ხაზს.</p>}
                      <p className="mt-2 text-xs text-ink-2">თითოეული სავალდებულო ველი ერთხელ დატოვეთ. გაგზავნისას მაღაზია ველებს შეავსებს.</p>
                      <dl className="my-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-ink-2">
                        {[...smsPlaceholders[kind], ...optional].map(name => (
                          <div key={name} className="contents">
                            <dt className="font-mono">{`{${name}}`}</dt><dd>{fieldLabel(kind, name)}{optional.includes(name) && " (არასავალდებულო)"}</dd>
                          </div>
                        ))}
                      </dl>
                      <button type="button" className="text-xs underline disabled:opacity-50" disabled={value === original}
                        onClick={() => setText(original)}>საწყისი ტექსტის აღდგენა</button>
                    </details>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="rounded-card bg-accent px-5 py-2 text-accent-ink disabled:opacity-60">
          {pending ? "ინახება…" : "შენახვა"}
        </button>
        {!dirty && !pending && state.saved && <span className="text-sm" role="status">პარამეტრები შენახულია.</span>}
        {!dirty && !pending && state.error && <span className="text-sm text-warn" role="alert">{state.error}</span>}
      </div>
    </form>
  );
}
