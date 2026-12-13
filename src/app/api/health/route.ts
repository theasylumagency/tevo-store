import { agrotradeSpeech } from "@/lib/catalog/store-speech";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getIndex } from "@/lib/catalog";
import { getStorefrontPresentation } from "@/config/presentation";

/** For uptime checks and the Docker healthcheck. */
export async function GET() {
  try {
    const [db, { visible, catalog }] = await Promise.all([getDb(), getIndex()]);
    await db.execute(sql`select 1`);
    const speech = agrotradeSpeech();
    return Response.json({ ok: true, ...(speech && {speech}), version: process.env.BUILD_SHA ?? "dev", presentation: getStorefrontPresentation(), products: visible.length, catalog: catalog.generated_at },
                         { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("health check failed", e);
    return Response.json({ ok: false }, { status: 503 });
  }
}
