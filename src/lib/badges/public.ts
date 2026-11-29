import "server-only";
import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { getCatalog } from "@/lib/catalog";
import { getCurrentHome, getSaleCounts, requestTime } from "@/lib/homepage/cache";
import { inWindow, localTime, type HomeDocument } from "@/lib/homepage/model";
import { buildBadges, NEW_DAYS, tbilisiDay } from "./model";
import { recentDebuts, upcomingPicks } from "./service";

async function badgeSchedule() {
  "use cache";
  cacheLife("hours");
  cacheTag("product-badges", "catalog");
  const now = Date.now();
  const [rows, debuts] = await Promise.all([upcomingPicks(tbilisiDay(now)), recentDebuts(now)]);
  return { days: rows.map(({ day, productId, reason }) => ({ day, productId, reason })), debuts };
}
export const badgeView = cache(async (preview?: HomeDocument, previewAt?: number) => {
  const [{ days, debuts }, catalog, sales, home] = await Promise.all([
    badgeSchedule(), getCatalog(), getSaleCounts(), preview ? null : getCurrentHome(),
  ]);
  const doc = preview ?? home!.document;
  const season = doc.seasonal;
  const timed = days.length || debuts.length || season.start || season.end || home?.schedule;
  const now = previewAt ?? (timed ? await requestTime() : 0);
  const byId = buildBadges(catalog.products, doc, days, debuts, sales, now);
  const daily = days.find(p => p.day === tbilisiDay(now));
  const dayProduct = daily && byId.get(daily.productId)?.badge?.kind === "daily" ?
    catalog.products.find(p => p.id === daily.productId) : undefined;
  const times = [localTime(season.start ?? ""), localTime(season.end ?? ""),
    localTime(home?.schedule?.start ?? ""), localTime(home?.schedule?.end ?? "")];
  for (const p of days) {
    const start = localTime(p.day + "T00:00");
    times.push(start, start + 86400_000);
  }
  for (const d of debuts) times.push(d.since + NEW_DAYS * 86400_000);
  const boundary = times.filter(t => t > now).sort((a, b) => a - b)[0] ?? null;
  return { byId, dayProduct, boundary, seasonOpen: inWindow(season.start ?? "", season.end ?? "", now) };
});
