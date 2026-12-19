import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CategoryLinks } from "@/components/storefront/CategoryLinks";
import { categoryAncestors } from "@/lib/catalog/category-navigation";
import { categoryIdsInTree, fromSlug, getIndex, getUnpricedIndex, getNavigation } from "@/lib/catalog";
import { Listing, ListingSkeleton } from "@/components/Listing";
import { Breadcrumbs } from "@/components/Header";
import { t } from "@/i18n";
import { CatalogIntro } from "@/components/storefront/CatalogIntro";
import { categoryIntroModel } from "@/lib/catalog/intro";
import { getStorefrontPresentation } from "@/config/presentation";

export async function generateStaticParams() {
  return (await getNavigation({ includeHidden: true })).map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: PageProps<"/catalog/[category]">): Promise<Metadata> {
  const { category } = await params;
  const c = (await getUnpricedIndex()).categories.get(fromSlug(category));
  return { title: c?.name, alternates: { canonical: `/catalog/${category}` } };   // filtered/sorted variants point here
}

async function CategoryContent({ params, searchParams }: PageProps<"/catalog/[category]">) {
  const { category } = await params;
  const nav = await getNavigation({ includeHidden: true });
  const cat = nav.find((c) => c.slug === category);
  const { visible, types, catalog, categories } = await getIndex();
  if (!cat || !cat.count) {
    const old = categories.get(fromSlug(category));
    if (!old) notFound();
    const targets = new Set(visible.filter(p => types.get(p.product_type)?.category === old.id).map(p => p.category));
    if (!targets.size) notFound();
    return <>
      <Breadcrumbs items={[{ href: "/", label: t("nav.home") }, { label: old.name }]}/>
      <h1 className="mb-3 text-2xl font-semibold">{old.name}</h1>
      <p className="mb-4">ამ კატეგორიის პროდუქტები სხვა ჯგუფებში გადავიტანეთ.</p>
      <div className="flex flex-wrap gap-2">
        {nav.filter(c => targets.has(c.id) && !c.nav_hidden).map(c =>
          <Link key={c.id} href={"/catalog/" + c.slug} className="rounded-lg border border-line px-4 py-3 hover:text-accent">{c.name}</Link>)}
        <Link href="/search" className="px-4 py-3 text-accent underline">სრული კატალოგი</Link>
      </div>
    </>;
  }
  const subtree = categoryIdsInTree(catalog.categories, cat.id);
  const base = visible.filter(p => subtree.has(p.category));
  const children = nav.filter(c => c.parent_id === cat.id && !c.nav_hidden);
  const catTypes = cat.types.map((ty) => types.get(ty.id)!).filter(Boolean);

  return (
    <>
      <Breadcrumbs items={[{ href: "/", label: t("nav.home") }, ...categoryAncestors(categories, cat), { label: cat.name }]} />
      <CatalogIntro presentation={getStorefrontPresentation()} {...categoryIntroModel(cat, base.length)}/>
      <CategoryLinks items={children}/>
      <Suspense fallback={<ListingSkeleton />}>
        <Listing base={base} types={catTypes} pathname={`/catalog/${cat.slug}`} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/**
 * params are awaited inside <Suspense>: with Partial Prefetching this is what lets Next build the
 * App Shell for this route and re-render pages in the background after POST /api/revalidate.
 * Unknown slugs never get here — the proxy answers them with a real 404.
 */
export default function CategoryPage(props: PageProps<"/catalog/[category]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <CategoryContent {...props} />
    </Suspense>
  );
}
