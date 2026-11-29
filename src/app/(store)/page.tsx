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
export default function Home() {
  return <Suspense fallback={<StorefrontLoading />}><PublishedHome/></Suspense>;
}
