import { Suspense } from "react";
import { typeIntroModel } from "@/lib/catalog/intro";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { categoryAncestors } from "@/lib/catalog/category-navigation";
import { categoryIdsInTree, fromSlug, getIndex, getUnpricedIndex, getNavigation } from "@/lib/catalog";
import { Listing, ListingSkeleton } from "@/components/Listing";
import { Breadcrumbs } from "@/components/Header";
import { t } from "@/i18n";
import { CatalogIntro } from "@/components/storefront/CatalogIntro";
import { getStorefrontPresentation } from "@/config/presentation";

export async function generateStaticParams() {
  return (await getNavigation({ includeHidden: true })).flatMap((c) => c.types.map((ty) => ({ category: c.slug, type: ty.slug })));
}

export async function generateMetadata({ params }: PageProps<"/catalog/[category]/[type]">): Promise<Metadata> {
  const { category, type } = await params;
  return { title: (await getUnpricedIndex()).types.get(fromSlug(type))?.name_plural, alternates: { canonical: `/catalog/${category}/${type}` } };
}

async function TypeContent({ params, searchParams }: PageProps<"/catalog/[category]/[type]">) {
  const { category, type } = await params;
  const { visible, types, categories, catalog } = await getIndex();
  const ty = types.get(fromSlug(type));
  const cat = categories.get(fromSlug(category));
  if (!ty || !cat) notFound();
  const subtree = categoryIdsInTree(catalog.categories, cat.id);
  const matches = visible.filter(p => p.product_type === ty.id);
  const scoped = matches.filter(p => subtree.has(p.category));
  // Existing links to a type's original category can outlive all its assignments.
  const base = !scoped.length && ty.category === cat.id ? matches : scoped;
  if (!base.length) notFound();

  return (
    <>
      <Breadcrumbs items={[{ href: "/", label: t("nav.home") }, ...categoryAncestors(categories, cat),
                           { href: `/catalog/${category}`, label: cat.name },
                           { label: ty.name_plural }]} />
      <CatalogIntro presentation={getStorefrontPresentation()} {...typeIntroModel(ty, base.length)}/>
      <Suspense fallback={<ListingSkeleton />}>
        <Listing base={base} types={[ty]} pathname={`/catalog/${category}/${type}`} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/**
 * params are awaited inside <Suspense>: with Partial Prefetching this is what lets Next build the
 * App Shell for this route and re-render pages in the background after POST /api/revalidate.
 * Unknown slugs never get here — the proxy answers them with a real 404.
 */
export default function TypePage(props: PageProps<"/catalog/[category]/[type]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <TypeContent {...props} />
    </Suspense>
  );
}
