import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { catalogRole } from "@/lib/auth/admin";
import { getIndex, getNavigation, toSlug } from "@/lib/catalog";
import { tasksForType } from "@/lib/decisions/tasks";
import { CatalogIntro } from "@/components/storefront/CatalogIntro";
import { ProductGrid } from "@/components/ProductGrid";
import { Breadcrumbs } from "@/components/Header";
import { t } from "@/i18n";
import lab from "@/presentations/asylum-lab/theme.module.css";
import { button, field } from "../../../catalog/styles";

export const metadata = { title: "კატალოგის დიზაინის შედარება", robots: { index: false, follow: false } };
const path = "/admin/homepage/preview/catalog";

async function Preview({ searchParams }: PageProps<"/admin/homepage/preview/catalog">) {
  const role = await catalogRole();
  if (!role) redirect("/admin/login?next=" + path);
  if (role !== "admin") redirect("/admin/catalog");
  const [sp, nav, { visible, types }] = await Promise.all([searchParams, getNavigation(), getIndex()]);
  const cat = nav.find(c => c.slug === sp.category) ?? nav[0];
  const selectedType = cat?.types.find(ty => ty.slug === sp.type);
  const ty = selectedType ? types.get(selectedType.id) : undefined;
  const presentation = sp.presentation === "standard" ? "standard" : "asylum-lab";
  const mobile = sp.screen === "mobile";
  const screen = mobile ? "mobile" : "desktop";
  const products = cat ? visible.filter(p => ty ? p.product_type === ty.id : p.category === cat.id) : [];
  const title = ty?.name_plural ?? cat?.name ?? "კატალოგი";
  function href(type: string) {
    return path + "?" + new URLSearchParams({ category: cat?.slug ?? "", type, presentation, screen });
  }

  return <div className="space-y-5">
    <Link href="/admin/homepage" className="text-sm text-accent underline">მთავარი გვერდის მართვაზე დაბრუნება</Link>
    <header><h1 className="text-2xl font-bold">კატალოგის დიზაინის შედარება</h1>
      <p className="mt-1 text-sm text-ink-2">რეალური კატალოგის ვიზუალური ნიმუში: სათაური, პროდუქტის ტიპები და პირველი ექვსი პროდუქტი. ფილტრები და მოქმედებები ამ წინასწარ ხედში არ მუშაობს. საჯარო მაღაზია არ იცვლება.</p></header>
    <form method="get" action={path} className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-surface p-4">
      <label className="text-sm">დიზაინი<select name="presentation" className={field} defaultValue={presentation}><option value="standard">Standard</option><option value="asylum-lab">Asylum Lab</option></select></label>
      <label className="text-sm">ეკრანი<select name="screen" className={field} defaultValue={screen}><option value="desktop">დესკტოპი</option><option value="mobile">მობილური</option></select></label>
      <label className="text-sm">კატეგორია<select name="category" className={field} defaultValue={cat?.slug ?? ""}>{nav.map(c => <option key={c.id} value={c.slug}>{c.name}</option>)}</select></label>
      <input type="hidden" name="type" value={selectedType?.slug ?? ""}/>
      <button className={button}>ჩვენება</button>
    </form>
    {cat && <nav aria-label="ნიმუშის პროდუქტის ტიპი" className="flex flex-wrap gap-2">
      <Link href={href("")} prefetch={false} aria-current={!ty ? "page" : undefined} className={button + (!ty ? " bg-accent-soft" : "")}>მთელი კატეგორია</Link>
      {cat.types.map(item => <Link key={item.id} href={href(item.slug)} prefetch={false}
        aria-current={item.id === ty?.id ? "page" : undefined} className={button + (item.id === ty?.id ? " bg-accent-soft" : "")}>{item.name}</Link>)}
    </nav>}
    {cat ? <div className="overflow-x-auto rounded-card border border-line bg-line/50 p-2">
      <div data-storefront-theme="" data-testid="catalog-design-preview" className="mx-auto bg-bg p-4 text-ink"
        style={{ width: mobile ? 390 : 1180, overflowY: "auto", scrollbarGutter: "stable" }}>
        <div className={presentation === "asylum-lab" ? lab.theme : undefined} inert>
          <Breadcrumbs items={[{ href: "/", label: t("nav.home") }, ...(ty ? [{ href: "/catalog/" + cat.slug, label: cat.name }] : []), { label: title }]}/>
          <CatalogIntro presentation={presentation} kind={ty ? "type" : "category"} title={title} count={products.length}
            lead={ty ? "შეადარე ფასი და ძირითადი მახასიათებლები. დეტალებისთვის გახსენი პროდუქტი." : "აირჩიე პროდუქტის ტიპი ან შეადარე პროდუქტები ფასითა და მახასიათებლებით."}
            links={ty ? tasksForType(ty.id).filter(task => task.id !== "parts").map(task => ({ id: task.id, href: "/choose/" + task.id, label: task.title + " — არჩევამდე რა გავარკვიო?" }))
              : cat.types.map(item => ({ id: item.id, href: "/catalog/" + cat.slug + "/" + toSlug(item.id), label: item.name, count: item.count }))}/>
          <ProductGrid products={products.slice(0, 6)} cols={3}/>
        </div>
      </div>
    </div> : <p role="status">კატალოგში პროდუქტი ჯერ არ არის.</p>}
  </div>;
}

export default function Page(props: PageProps<"/admin/homepage/preview/catalog">) {
  return <Suspense><Preview {...props}/></Suspense>;
}
