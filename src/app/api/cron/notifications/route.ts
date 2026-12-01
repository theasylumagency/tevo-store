import { revalidateTag } from "next/cache";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { eq } from "drizzle-orm";
import { readPairedCanonicalCatalog, readPairedCanonicalPhoto } from "@/lib/khidi/showcase";
import { prefetchCanonicalGalleries } from "@/lib/khidi/reviewed-media";
import { importCatalog } from "@/lib/catalog/editorial";
import { purgeSearchSamples } from "@/lib/analytics/search-report";
import { expireDueShowcaseHolds, reconcileShowcase } from "@/lib/orders/showcase";
import { dispatch } from "@/lib/messaging/outbox";
import { hasBearer } from "@/lib/auth/bearer";
import { purgeKhidiWebhookReceipts } from "@/lib/khidi/webhook";

// The notifier already calls this route once a minute. A restarted app can check immediately.
let checkAfter = 0;
async function refreshActiveShowcase() {
  if (Date.now() < checkAfter) return;
  checkAfter = Date.now() + 55_000;
  try {
    await expireDueShowcaseHolds().catch(() => console.error("Showcase reservation expiry unavailable"));
    if (await importCatalog(undefined, true)) revalidateTag("catalog", { expire: 0 });
  } catch {
    console.error("Showcase refresh unavailable; keeping the local publication");
  }
}

// Independent, bounded cache warming. Never activate the canonical source from this job.
let canonicalCheckAfter = 0;
let canonicalRunning = false;
async function refreshCanonicalPhotos() {
  if (canonicalRunning || Date.now() < canonicalCheckAfter) return;
  canonicalRunning = true;
  canonicalCheckAfter = Date.now() + 5 * 60_000;
  try {
    const db = await getDb();
    const [row] = await db.select({key:schema.storeCatalogs.pairedStoreKey}).from(schema.storeCatalogs)
      .where(eq(schema.storeCatalogs.storeId,getStore().id));
    if (!row?.key) return;
    const paired = await readPairedCanonicalCatalog();
    if (paired.storeKey !== row.key) return;
    if (await prefetchCanonicalGalleries(paired.input.source,
      (product,digest)=>readPairedCanonicalPhoto(paired.binding,paired.storeKey,product,digest))) {
      revalidateTag("media",{expire:0});
    }
  } catch {
    console.error("Canonical photo preparation unavailable; active catalog unchanged");
  } finally { canonicalRunning = false; }
}

/**
 * Retries queued / failed notifications. Call every minute from the server's cron:
 *   * * * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_TOKEN" https://rodo.ge/api/cron/notifications
 */
export async function POST(req: Request) {
  if (!hasBearer(req, "CRON_TOKEN")) return Response.json({ error: "unauthorized" }, { status: 401 });
  const [result] = await Promise.all([dispatch(undefined, 100), refreshActiveShowcase(), refreshCanonicalPhotos(), reconcileShowcase().catch(() => console.error("Showcase reservation reconciliation unavailable")), purgeSearchSamples().catch(() => console.error("search retention unavailable")), purgeKhidiWebhookReceipts().catch(() => console.error("webhook receipt retention unavailable"))]);
  return Response.json(result);
}
