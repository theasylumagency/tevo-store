import { getStorefrontPresentation } from "@/config/presentation";
import { getNavigation } from "@/lib/catalog";
import { menuRoots } from "@/lib/catalog/category-navigation";
import { featuredCategories } from "@/lib/homepage/selection";
import { catalogPage } from "@/presentations/agrotrade/catalog";
import { regionPhotos } from "@/presentations/agrotrade/regionPhotos";
import { Suspense } from "react";
import { HomeContent } from "@/components/homepage/HomeContent";
import { getCurrentHome, requestTime } from "@/lib/homepage/cache";
import { inWindow } from "@/lib/homepage/model";
import { StorefrontLoading } from "@/components/storefront/StorefrontLoading";

async function PublishedHome() {
  const { document: doc } = await getCurrentHome();
  const now = doc.offer.start || doc.offer.end ? await requestTime() : 0;
  return <HomeContent doc={doc} offerOpen={inWindow(doc.offer.start, doc.offer.end, now)}/>;
}
// Use the same published category order as FieldCatalog. The selected URL
// must match <picture> exactly, including on a cold mobile load.
async function SceneHint() {
  if (getStorefrontPresentation() !== "agrotrade") return null;
  const [{ document: doc }, nav] = await Promise.all([getCurrentHome(), getNavigation()]);
  if (!doc.layouts[doc.preset].includes("catalog") || doc.intro.photo || doc.intro.mobilePhoto) return null;
  const roots = menuRoots(nav);
  const first = doc.categoryIds.length ? featuredCategories(doc.categoryIds, nav)[0] ?? roots[0] : roots[0];
  const scene = first && catalogPage(first).scene;
  if (!scene) return null;
  const urls = regionPhotos[scene.file];
  // Only mobile needs an early hint. A second conditional preload would fire
  // again on rotation, even after the visitor chose a different category.
  return <link rel="preload" as="image" href={urls.mobile} media="(max-width: 875px)" fetchPriority="high"/>;
}

export default function Home() {
  return <>
    <Suspense><SceneHint/></Suspense>
    <Suspense fallback={<StorefrontLoading />}><PublishedHome/></Suspense>
  </>;
}
