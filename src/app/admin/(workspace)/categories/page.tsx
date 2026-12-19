import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getStore } from "@/config/store";
import { catalogRole } from "@/lib/auth/admin";
import { readCategoryEditor } from "@/lib/catalog/category-editor";
import { getAvailableMedia } from "@/lib/media";
import { CategoryEditor } from "./CategoryEditor";

export const metadata = { title: "კატეგორიები" };

async function Workspace() {
  const role = await catalogRole();
  if (!role) redirect("/admin/login?next=/admin/categories");
  if (role !== "admin") redirect("/admin/catalog");
  const state = await readCategoryEditor(await getAvailableMedia());
  return <div className="space-y-5">
    <header className="page-head">
      <div>
        <h1>კატეგორიები</h1>
        <p>ცვლილებები გამოჩნდება მხოლოდ ამ მაღაზიაში ({getStore().shortName}). კატეგორიების დამატება და პროდუქტების გადატანა საერთო კატალოგიდან შეგიძლია.</p>
      </div>
      <div className="page-head-tools">
        <Link href="/admin/homepage" className="btn-quiet">მთავარი გვერდის ბლოკები</Link>
        <a href="/search" target="_blank" rel="noopener" className="btn-quiet">კატალოგის ნახვა ↗</a>
      </div>
    </header>
    {state.categories.length ? <CategoryEditor initial={state}/> : <p>კატალოგში კატეგორიები ჯერ არ არის.</p>}
  </div>;
}

export default function Page() {
  return <Suspense fallback={<p>კატეგორიები იტვირთება…</p>}><Workspace/></Suspense>;
}
