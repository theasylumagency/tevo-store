import { Suspense } from "react";
import Link from "next/link";
import { tasksForType } from "@/lib/decisions/tasks";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { fromSlug, getIndex, getUnpricedIndex, getNavigation } from "@/lib/catalog";
import { Listing, ListingSkeleton } from "@/components/Listing";
import { Breadcrumbs } from "@/components/Header";
import { t } from "@/i18n";
import ui from "@/components/storefront/foundation.module.css";
import css from "@/components/storefront/catalog.module.css";

export async function generateStaticParams() {
  return (await getNavigation()).flatMap((c) => c.types.map((ty) => ({ category: c.slug, type: ty.slug })));
}

export async function generateMetadata({ params }: PageProps<"/catalog/[category]/[type]">): Promise<Metadata> {
  const { category, type } = await params;
  return { title: (await getUnpricedIndex()).types.get(fromSlug(type))?.name_plural, alternates: { canonical: `/catalog/${category}/${type}` } };
}

async function TypeContent({ params, searchParams }: PageProps<"/catalog/[category]/[type]">) {
  const { category, type } = await params;
  const { visible, types, categories } = await getIndex();
  const ty = types.get(fromSlug(type));
  const cat = categories.get(fromSlug(category));
  if (!ty || !cat || ty.category !== cat.id) notFound();
  const base = visible.filter((p) => p.product_type === ty.id);
  if (!base.length) notFound();
  const tasks = tasksForType(ty.id).filter(task=>task.id!=="parts");

  return (
    <>
      <Breadcrumbs items={[{ href: "/", label: t("nav.home") }, { href: `/catalog/${category}`, label: cat.name },
                           { label: ty.name_plural }]} />
      <header className={css.pageHead}>
        <h1 className={ui.pageTitle}>{ty.name_plural}</h1>
        <p className={ui.lead}>შეადარე ფასი და ძირითადი მახასიათებლები. დეტალებისთვის გახსენი პროდუქტი.</p>
        {tasks.length > 0 && <div className={ui.actions}>{tasks.map(task => <Link key={task.id} href={"/choose/" + task.id} className={ui.quietAction}>{task.title} — არჩევამდე რა გავარკვიო?</Link>)}</div>}
      </header>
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
