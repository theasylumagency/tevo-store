import { getStorefrontPresentation } from "@/config/presentation";
import { CampaignHeroHint } from "@/presentations/rodo/Home";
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
async function HomeImageHint() {
  if (getStorefrontPresentation() !== "rodo") return null;
  const { document: { rodoHero } } = await getCurrentHome();
  return rodoHero?.photo || rodoHero?.mobilePhoto ? null : <CampaignHeroHint/>;
}

export default function Home() {
  return <>
    <Suspense><HomeImageHint/></Suspense>
    <Suspense fallback={<StorefrontLoading />}><PublishedHome/></Suspense>
  </>;
}
