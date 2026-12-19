"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { saveCategoriesAction } from "@/app/actions/categories";
import { uploadHomePhotoAction } from "@/app/actions/homepage";
import { AdminIcon } from "@/components/admin/AdminIcon";
import type { readCategoryEditor } from "@/lib/catalog/category-editor";
import { categoryIdsInTree } from "@/lib/catalog/category-tree";
import {
  categoryConflict, inheritedCategories, localCategories, type CategoryEdit, type CategoryPreferences,
} from "@/lib/catalog/category-preferences";
import type { Category } from "@/lib/catalog/types";
import { field } from "../catalog/styles";

type Workspace = Awaited<ReturnType<typeof readCategoryEditor>>;
type Photo = Workspace["photos"][number];

function PhotoPicker({ category, photos, choose, upload }: {
  category: Category; photos: Photo[]; choose: (value?: string) => void; upload: (file: File) => void;
}) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(12);
  const rank = (p: Photo) => p.category === category.id ? 0 : !p.category ? 1 : 2;
  const matches = photos.filter(p => p.label.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => rank(a) - rank(b));
  return <section className="min-w-0 space-y-3 border-t border-line pt-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-semibold">კატეგორიის ფოტო</h3>
      {category.photo && <button type="button" className="text-sm text-accent underline" onClick={() => choose()}>ავტომატური არჩევა</button>}
    </div>
    {category.photo && <div className="relative aspect-[5/2] overflow-hidden rounded-card bg-bg">
      <Image fill sizes="(max-width: 1024px) 90vw, 420px" className="object-contain" src={"/media/" + category.photo} alt="არჩეული ფოტო"/>
    </div>}
    <details className="rounded-card border border-line bg-bg p-3">
      <summary className="cursor-pointer text-sm font-medium">მედიათეკიდან არჩევა</summary>
      <div className="mt-3 space-y-3">
        <input type="search" className={field} value={query} placeholder="მოძებნე პროდუქტით" aria-label="ფოტოს ძებნა"
          onChange={e => { setQuery(e.target.value); setLimit(12); }}/>
        <div className="grid max-h-64 grid-cols-3 gap-2 overflow-auto p-1 sm:grid-cols-4">
          {matches.slice(0, limit).map(p => <button type="button" key={p.file} title={p.label} aria-label={p.label}
            className="relative aspect-square overflow-hidden rounded-card border border-line bg-surface aria-pressed:ring-2 aria-pressed:ring-accent"
            aria-pressed={category.photo === p.file} onClick={() => choose(p.file)}>
            <Image fill sizes="110px" className="object-contain" src={"/media/" + p.file} alt=""/>
          </button>)}
        </div>
        {!matches.length && <p className="text-sm text-ink-2">ფოტო ვერ მოიძებნა.</p>}
        {matches.length > limit && <button type="button" className="btn-quiet" onClick={() => setLimit(limit + 24)}>მეტი ფოტო</button>}
      </div>
    </details>
    <label className="block text-sm font-medium">ახალი ფოტოს ატვირთვა
      <input type="file" accept="image/jpeg,image/png,image/webp,image/avif"
        className="mt-1 block w-full file:mr-2 file:rounded-card file:border file:border-line file:bg-bg file:px-3 file:py-2"
        onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) upload(file); }}/>
    </label>
    <p className="text-xs text-ink-2">JPG, PNG, WebP ან AVIF · მაქსიმუმ 8 მბ</p>
  </section>;
}

export function CategoryEditor({ initial }: { initial: Workspace }) {
  // Keep the original source version with the draft, including across server action refreshes.
  const [source] = useState(initial);
  const [saved, setSaved] = useState({ revision: source.revision, document: source.document });
  const [draft, setDraft] = useState<CategoryPreferences>(source.document);
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState(source.categories[0].id);
  const [photos, setPhotos] = useState(source.photos);
  const [message, setMessage] = useState<{ error?: string; success?: string; conflict?: boolean }>({});
  const [saving, save] = useTransition();
  const [uploading, upload] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.document);
  const categories = localCategories(source.categories, draft);
  const active = categories.find(c => c.id === selected)!;
  const original = source.categories.find(c => c.id === selected)!;
  const override = draft.edits.find(e => e.id === selected);
  const descendants = categoryIdsInTree(categories, selected);
  const rows: { category: Category; depth: number; count: number }[] = [];
  function append(parent: string | null, depth: number) {
    for (const category of categories.filter(c => (c.parent_id ?? null) === parent)) {
      const branch = categoryIdsInTree(categories, category.id);
      const count = source.categories.reduce((n, c) => n + (branch.has(c.id) ? c.count : 0), 0);
      rows.push({ category, depth, count });
      append(category.id, depth + 1);
    }
  }
  append(null, 0);

  function change(next: CategoryPreferences) {
    const conflict = categoryConflict(source.categories, next.edits);
    if (conflict) { setMessage({ error: conflict.message }); return; }
    setMessage({});
    setDraft(next);
  }

  function edit(fields: Partial<Omit<CategoryEdit, "id">>) {
    const item = { id: selected, ...override, ...fields };
    for (const key of Object.keys(item) as (keyof CategoryEdit)[]) if (item[key] === undefined) delete item[key];
    const edits = draft.edits.filter(e => e.id !== selected);
    if (Object.keys(item).length > 1) edits.push(item);
    change({ ...draft, edits });
  }

  function move(first: string, second: string) {
    const order = categories.map(c => c.id);
    const a = order.indexOf(first), b = order.indexOf(second);
    [order[a], order[b]] = [order[b], order[a]];
    change({ ...draft, order });
  }

  function uploadPhoto(file: File) {
    upload(async () => {
      if (file.size > 8 * 1024 * 1024) return setMessage({ error: "ფოტოს ზომა 8 მბ-ს არ უნდა აღემატებოდეს." });
      const data = new FormData();
      data.set("file", file);
      try {
        const result = await uploadHomePhotoAction(data);
        if (!result.file) return setMessage({ error: result.error ?? "ფოტო ვერ აიტვირთა." });
        setPhotos([{ file: result.file, label: file.name }, ...photos]);
        edit({ photo: result.file });
      } catch {
        setMessage({ error: "ფოტოს ატვირთვა ვერ მოხერხდა. სცადე ხელახლა." });
      }
    });
  }

  function publish() {
    save(async () => {
      try {
        const result = await saveCategoriesAction({ document: draft, revision: saved.revision, version: source.version });
        if (!result.saved) { setMessage(result); return; }
        setSaved(result.saved);
        setDraft(result.saved.document);
        setMessage({ success: "ცვლილებები გამოქვეყნდა." });
      } catch {
        setMessage({ error: "კავშირი გაწყდა. გადაამოწმე გამოქვეყნების შედეგი." });
      }
    });
  }

  const editor = <section aria-label="არჩეული კატეგორია" className="min-w-0 space-y-4 rounded-card border border-line bg-surface p-4 sm:p-5">
    <div className="space-y-1">
      <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{active.name}</h2>
      <p className="text-sm text-ink-2">საერთო კატალოგში · {original.name}</p>
    </div>
    <label className="block space-y-1 text-sm font-medium">
      <span>სახელი ამ მაღაზიაში</span>
      <input className={field} maxLength={100} placeholder={original.name} value={override?.name ?? ""}
        onChange={e => edit({ name: e.target.value || undefined })}/>
      <span className="block text-xs font-normal text-ink-2">ცარიელი ველი საერთო კატალოგის სახელს ინარჩუნებს.</span>
    </label>
    <label className="block min-w-0 space-y-1 text-sm font-medium">
      <span>მშობელი კატეგორია</span>
      <select className={field + " min-w-0 max-w-full"} value={override?.parent_id === null ? "-" : override?.parent_id ?? ""}
        onChange={e => edit({ parent_id: e.target.value === "-" ? null : e.target.value || undefined })}>
        <option value="">საერთო კატალოგის მიხედვით · {categories.find(c => c.id === original.parent_id)?.name ?? "ზედა დონე"}</option>
        <option value="-">ზედა დონე</option>
        {rows.filter(r => !descendants.has(r.category.id)).map(({ category, depth }) =>
          <option key={category.id} value={category.id}>{"— ".repeat(depth)}{category.name}</option>)}
      </select>
    </label>
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input type="checkbox" checked={!active.nav_hidden} className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
        onChange={e => edit({ nav_hidden: e.target.checked ? undefined : true })}/>
      <span className="font-medium">მენიუში ჩვენება
        <span className="mt-1 block text-xs leading-5 font-normal text-ink-2">
          დამალვისას პროდუქტები და პირდაპირი ბმულები ხელმისაწვდომი დარჩება. ქვეკატეგორიები ცალკე იმართება.
        </span>
      </span>
    </label>
    <PhotoPicker key={selected} category={active} photos={photos} choose={photo => edit({ photo })} upload={uploadPhoto}/>
    {override && <button type="button" className="text-sm text-accent underline"
      onClick={() => change({ ...draft, edits: draft.edits.filter(e => e.id !== selected) })}>კატეგორიის საწყისი პარამეტრები</button>}
  </section>;

  return <fieldset disabled={saving || uploading} className="min-w-0 space-y-4">
    <div className="grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
      <section className="min-w-0 rounded-card border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4">
          <h2 className="font-semibold">მენიუს წყობა</h2>
          {draft.order.length > 0 && <button type="button" className="text-sm text-accent underline"
            onClick={() => change({ ...draft, order: [] })}>საწყისი რიგითობა</button>}
        </div>
        <ol className="border-t border-line">
          {rows.map(({ category: c, count, depth }) => {
            const siblings = categories.filter(item => (item.parent_id ?? null) === (c.parent_id ?? null));
            const index = siblings.findIndex(item => item.id === c.id);
            const chosen = selected === c.id;
            return <li key={c.id} className="border-b border-line last:border-0">
              <div className={"flex items-center gap-1 py-1 pr-2 " + (chosen ? "bg-accent-soft" : "")}
                style={{ paddingInlineStart: 4 + depth * 12 }}>
                <button type="button" className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left"
                  aria-pressed={chosen} onClick={() => { setExpanded(!chosen || !expanded); setSelected(c.id); setMessage({}); }}>
                  <span className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-card border border-line bg-bg text-ink-2">
                    {c.photo ? <Image fill sizes="40px" className="object-cover" src={"/media/" + c.photo} alt=""/> : <AdminIcon name="categories"/>}
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block text-sm font-semibold">{c.name}</span>
                    <span className="block text-xs text-ink-2">{count} პროდუქტი{c.nav_hidden ? " · მენიუში დამალულია" : count === 0 ? " · ცარიელია" : ""}</span>
                  </span>
                </button>
                {[-1, 1].map(step => <button type="button" key={step} aria-label={c.name + (step < 0 ? " ზემოთ" : " ქვემოთ")}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-card hover:bg-bg disabled:opacity-25"
                  disabled={!siblings[index + step]} onClick={() => move(c.id, siblings[index + step].id)}>
                  <span className={step < 0 ? "-rotate-90" : "rotate-90"}><AdminIcon name="chevron"/></span>
                </button>)}
              </div>
              {chosen && expanded && <div className="lg:hidden">{editor}</div>}
            </li>;
          })}
        </ol>
      </section>
      <div className="hidden min-w-0 lg:sticky lg:top-3 lg:block">{editor}</div>
    </div>
    <div className="sticky bottom-1 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-3 shadow-lg">
      <div className="min-w-0 flex-1 basis-48 text-sm">
        {message.error ? <p role="alert" className="text-warn">{message.error} {message.conflict &&
          <a className="underline" target="_blank" rel="noopener" href="/admin/categories">განახლებული ვერსია ↗</a>}</p>
          : <p role="status">{uploading ? "ფოტო იტვირთება…" : saving ? "ქვეყნდება…" : message.success ??
            (dirty ? "ცვლილებები ჯერ არ გამოქვეყნებულა." : "აირჩიე კატეგორია ან შეცვალე რიგითობა ისრებით.")}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {dirty && <button type="button" className="btn-quiet" onClick={() => change(saved.document)}>გაუქმება</button>}
        {!dirty && (!!draft.edits.length || !!draft.order.length) &&
          <button type="button" className="btn-quiet" onClick={() => change(inheritedCategories)}>საწყისი პარამეტრები</button>}
        <button type="button" disabled={!dirty} className="btn-primary disabled:opacity-50" onClick={publish}>გამოქვეყნება</button>
      </div>
    </div>
  </fieldset>;
}
