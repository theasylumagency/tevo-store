import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
const samples = schema.searchSamples;

export async function purgeSearchSamples() {
  await (await getDb()).delete(samples).where(lt(samples.createdAt, sql`current_timestamp - interval '30 days'`));
}

export async function searchReport(days: number, review: boolean) {
  const db = await getDb();
  const where = and(eq(samples.storeId, getStore().id), eq(samples.review, review),
    gte(samples.createdAt, sql`current_timestamp - ${days} * interval '1 day'`));
  const volume = sql<number>`count(*)::int`;
  const misses = sql<number>`count(*) filter (where ${samples.count} = 0 or ${samples.reformulation} is not null or ${samples.feedback} = 'no')::int`;
  const [recent, groups] = await Promise.all([
    db.select().from(samples).where(where).orderBy(desc(samples.createdAt)).limit(50),
    db.select({ phrase: samples.phrase, volume, misses }).from(samples).where(where)
      .groupBy(samples.phrase).orderBy(desc(misses), desc(volume), samples.phrase).limit(10),
  ]);
  return { recent, groups };
}
