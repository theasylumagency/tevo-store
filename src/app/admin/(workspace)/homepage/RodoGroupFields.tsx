"use client";

import type { Catalog, Product } from "@/lib/catalog/types";
import { collectionSortNames, MAX_RODO_GROUPS, newRodoGroup, type HomeDocument, type RodoGroup } from "@/lib/homepage/model";
import { selectRodoGroups } from "@/lib/homepage/rodo-groups";
import { button } from "../catalog/styles";
import { Choice, ProductPicker, ProductSummary, TextField, type Option } from "./editor-controls";

const sources = [
  { value: "type", label: "პროდუქტის ტიპი" },
  { value: "category", label: "კატეგორია" },
  { value: "manual", label: "ხელით შერჩევა" },
  { value: "offers", label: "მოქმედი აქციები" },
  { value: "sales", label: "ყველაზე გაყიდვადი" },
];
function move<T>(items: T[], index: number, step: number): T[] {
  const next = [...items]; [next[index],next[index+step]] = [next[index+step],next[index]]; return next;
}
export function RodoGroupFields({ groups, catalog, products, types, categories, photos, sales, doc, onChange }: {
  groups: RodoGroup[]; catalog: Catalog; products: Product[]; types: Option[]; categories: Option[]; photos: Set<string>; sales: string[];
  doc: HomeDocument; onChange: (groups: RodoGroup[]) => void;
}) {
  const previews = selectRodoGroups({ ...doc, rodoGroups: groups },catalog,sales);
  const patch = (id: string, values: Partial<RodoGroup>) => onChange(groups.map(g => g.id === id ? { ...g, ...values } : g));
  return <div className="space-y-4" data-testid="rodo-group-settings">
    <p className="text-sm text-ink-2">მუდმივი ბლოკი და დამატებით მაქსიმუმ {MAX_RODO_GROUPS-1} ბლოკი. თითოეული აჩვენებს ოთხამდე პროდუქტს. ცარიელი სათაური ავტომატურად ივსება. „ახლა ნახულობენ“ დაემატება მხოლოდ პროდუქტის დონეზე სანდო მონაცემის არსებობისას.</p>
    {groups.map((group,index) => {
      const preview = previews.find(p => p.id === group.id && !p.fallback);
      return <section key={group.id} data-testid="rodo-group-editor" className="space-y-3 rounded-card border border-line p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">ბლოკი {index+1}</h3>
          <div className="flex gap-2"><button type="button" className={button} disabled={index===0} aria-label={`ბლოკი ${index+1} ზემოთ`} onClick={() => onChange(move(groups,index,-1))}>↑</button>
            <button type="button" className={button} disabled={index===groups.length-1} aria-label={`ბლოკი ${index+1} ქვემოთ`} onClick={() => onChange(move(groups,index,1))}>↓</button>
            <button type="button" className={button} disabled={groups.length===1} onClick={() => onChange(groups.filter(g=>g.id!==group.id))}>ამოღება</button></div></div>
        <TextField label="სათაური (არასავალდებულო)" value={group.title} onChange={title=>patch(group.id,{title})}/>
        <TextField label="მოკლე აღწერა" value={group.text} long onChange={text=>patch(group.id,{text})}/>
        <Choice label="შერჩევის წყარო" value={group.source} options={sources} onChange={source=>patch(group.id,{ source: source as RodoGroup["source"], value: "", ids: [], sort: "recommended" })}/>
        {group.source==="type" && <Choice label="პროდუქტის ტიპი" value={group.value} options={types} empty="აირჩიე ტიპი" onChange={value=>patch(group.id,{value})}/>}
        {group.source==="category" && <Choice label="კატეგორია" value={group.value} options={categories} empty="აირჩიე კატეგორია" onChange={value=>patch(group.id,{value})}/>}
        {(group.source==="category" || group.source==="type" || group.source==="offers") && <Choice label="დალაგება" value={group.sort} options={Object.entries(collectionSortNames).map(([value,label])=>({value,label}))} onChange={sort=>patch(group.id,{sort:sort as RodoGroup["sort"]})}/>}
        {group.source==="manual" && <div className="space-y-2">
          {group.ids.map((id,i)=>{ const p=products.find(p=>p.id===id); return <div key={id} className="flex flex-wrap items-center gap-2 rounded-card border border-line p-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">{p?<ProductSummary product={p} photos={photos}/>:<span>{id} · მიუწვდომელია</span>}</div>
            <button type="button" className={button} aria-label="პროდუქტი ზემოთ" disabled={!i} onClick={()=>patch(group.id,{ids:move(group.ids,i,-1)})}>↑</button>
            <button type="button" className={button} aria-label="პროდუქტი ქვემოთ" disabled={i===group.ids.length-1} onClick={()=>patch(group.id,{ids:move(group.ids,i,1)})}>↓</button>
            <button type="button" className={button} onClick={()=>patch(group.id,{ids:group.ids.filter(v=>v!==id)})}>ამოღება</button></div>;})}
          {group.ids.length<4 && <ProductPicker label="პროდუქტის დამატება" products={products} photos={photos} exclude={group.ids} onChange={id=>patch(group.id,{ids:[...group.ids,id]})}/>}
        </div>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={group.onlyInStock} onChange={e=>patch(group.id,{onlyInStock:e.target.checked})}/>მხოლოდ დადასტურებულ მარაგში</label>
        <div className="space-y-2 border-t border-line pt-3">
          <p className="font-medium" aria-live="polite">{preview ? preview.title + " · " + preview.products.length + " პროდუქტი" : "ამ ბლოკში ამჟამად პროდუქტი არ გამოჩნდება"}</p>
          {preview?.products.map(p=><div key={p.id} className="flex items-center gap-2 rounded-card bg-bg p-2"><ProductSummary product={p} photos={photos}/></div>)}
        </div>
      </section>;
    })}
    {previews[0]?.fallback && <p className="rounded-card bg-warn-soft p-3 text-sm text-warn">შერჩეული ბლოკები ცარიელია. გამოჩნდება {previews[0].title}.</p>}
    <button type="button" className={button} disabled={groups.length>=MAX_RODO_GROUPS} onClick={()=>onChange([...groups,newRodoGroup(crypto.randomUUID(),"")])}>+ ბლოკის დამატება</button>
  </div>;
}
