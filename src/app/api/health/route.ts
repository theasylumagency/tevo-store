import { connection } from "next/server";
import { storeSpeech } from "@/lib/catalog/store-speech";
import { searchIntentConfig } from "@/lib/catalog/search-provider";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getIndex } from "@/lib/catalog";
import { getStorefrontPresentation } from "@/config/presentation";

/** For uptime checks and the Docker healthcheck. */
export async function GET() {
  // Health reflects the runtime publication, never the build-time sample.
  await connection();
  try {
    const [db, { visible, catalog }] = await Promise.all([getDb(), getIndex()]);
    await db.execute(sql`select 1`);
    const speech = storeSpeech();
    const presentation = getStorefrontPresentation();
    const search = presentation === "agrotrade" ? { searchIntent: { configured: !!searchIntentConfig() }, plotIntent: { configured: !!searchIntentConfig() } } : {};
    return Response.json({ ok: true, ...(speech && {speech}), ...search, version: process.env.BUILD_SHA ?? "dev", presentation, products: visible.length, catalog: catalog.generated_at },
                         { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("health check failed", e);
    return Response.json({ ok: false }, { status: 503 });
  }
}
