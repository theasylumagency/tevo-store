import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, gte } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb } from "@/db";
import { dailyPicks, productDebuts } from "@/db/schema";
import { lockedCatalog } from "@/lib/catalog/lock";
import { homeEligible } from "@/lib/homepage/selection";
import { NEW_DAYS, tbilisiDay, validDay } from "./model";

export class PickError extends Error {}

export async function upcomingPicks(from: string) {
  return (await getDb()).select().from(dailyPicks).where(and(eq(dailyPicks.storeId, getStore().id),
    gte(dailyPicks.day, from))).orderBy(asc(dailyPicks.day));
}
export async function recentDebuts(now: number) {
  const rows = await (await getDb()).select().from(productDebuts).where(and(eq(productDebuts.storeId, getStore().id),
    gte(productDebuts.firstPublished, new Date(now - NEW_DAYS * 86400_000))));
  return rows.flatMap(d => d.firstPublished ? [{ productId: d.productId, since: d.firstPublished.getTime() }] : []);
}
export async function changePick(day: string, revision: string, pick: { productId: string; reason: string } | null, actor: string) {
  if (!validDay(day)) throw new PickError("აირჩიე კალენდრის დღე.");
  await (await getDb()).transaction(async tx => {
    const row = await lockedCatalog(tx);
    if (day < tbilisiDay(Date.now())) throw new PickError("აირჩიე დღევანდელი ან მომავალი დღე.");
    const key = and(eq(dailyPicks.storeId, row.storeId), eq(dailyPicks.day, day));
    const [previous] = await tx.select().from(dailyPicks).where(key);
    if ((previous?.revision ?? "") !== revision) throw new PickError("ამ დღის შერჩევა შეიცვალა. გადაამოწმე განახლებული ჩანაწერი.");
    if (!pick) {
      if (!previous) throw new PickError("ამ დღეზე პროდუქტი შერჩეული არ არის.");
      await tx.delete(dailyPicks).where(key);
      return;
    }
    const product = row.published.products.find(p => p.id === pick.productId);
    if (!product || !homeEligible(product)) throw new PickError("აირჩიე გამოქვეყნებული პროდუქტი, რომელსაც აქვს ფასი და არ არის ამოწურული.");
    const reason = pick.reason.trim();
    if (!reason || reason.length > 200) throw new PickError("დაწერე შერჩევის მოკლე მიზეზი, მაქსიმუმ 200 სიმბოლო.");
    const values = { productId: product.id, reason, actor, revision: randomUUID() };
    await tx.insert(dailyPicks).values({ storeId: row.storeId, day, ...values })
      .onConflictDoUpdate({ target: [dailyPicks.storeId, dailyPicks.day], set: values });
  });
}
