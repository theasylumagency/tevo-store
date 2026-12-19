import Image from "next/image";
import Link from "next/link";
import type { NavigationCategory } from "@/components/StoreNavigation";
import { CategoryIcon } from "@/components/StoreIcons";
import css from "./catalog.module.css";

export function CategoryMark({ category, size }: { category: NavigationCategory; size: number }) {
  return category.photo
    ? <Image src={"/media/" + category.photo} alt="" width={size} height={size} className="aspect-square shrink-0 rounded-md object-cover"/>
    : <CategoryIcon category={category.id} size={size} className="shrink-0"/>;
}

export function CategoryLinks({ items, close }: { items: NavigationCategory[]; close?: () => void }) {
  if (!items.length) return null;
  return <nav aria-label="ქვეკატეგორიები" className="my-4">
    <h2 className="mb-2 text-sm font-semibold text-ink-2">ქვეკატეგორიები</h2>
    <div className="grid gap-2 sm:grid-cols-2">
      {items.map(c => <Link key={c.id} href={"/catalog/" + c.slug} onNavigate={close} className={css.directoryLink}>
        <CategoryMark category={c} size={32}/>
        <span className="min-w-0 flex-1">{c.name}</span>
        <span aria-label={c.count + " პროდუქტი"}>{c.count}</span>
      </Link>)}
    </div>
  </nav>;
}
