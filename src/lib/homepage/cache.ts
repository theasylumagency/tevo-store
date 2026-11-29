import { cache } from "react";
import { getCatalog } from "@/lib/catalog";
import { localTime } from "./model";
import { resolveHomePublication } from "./runtime";
import { connection } from "next/server";
import { cacheLife, cacheTag } from "next/cache";
import { confirmedSaleCounts } from "./sales";
import { activatePermanentHome, readHomePublication } from "./service";

export async function getHomePublication() {
  "use cache";
  cacheLife("hours");
  cacheTag("homepage");
  return readHomePublication();
}

export async function getActivatedHomePublication(scheduleStart: string) {
  "use cache";
  // The start identifies this due release in the cache key. A newly scheduled future
  // release has a different start, including when it races an older public request.
  void scheduleStart;
  cacheLife("hours");
  cacheTag("homepage", "catalog");
  return activatePermanentHome();
}

export async function getSaleCounts() {
  "use cache";
  cacheLife("minutes");
  cacheTag("home-sales");
  return confirmedSaleCounts();
}
export async function getTopSellers() {
  return (await getSaleCounts()).map(s => s.id);
}

export async function requestTime() {
  await connection();
  return Date.now();
}

export const getCurrentHome = cache(async () => {
  let publication = await getHomePublication();
  if (!publication.schedule) return { document: publication.published, schedule: null };
  const now = await requestTime();
  if (!publication.schedule.end && localTime(publication.schedule.start) <= now) {
    publication = await getActivatedHomePublication(publication.schedule.start);
  }
  return { document: resolveHomePublication(publication, await getCatalog(), now).document, schedule: publication.schedule };
});
