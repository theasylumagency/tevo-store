import { processProductAlerts } from "@/lib/messaging/alerts";
import { processReminders } from "@/lib/messaging/schedules";
import { automaticCatalog, pollAgrotrade } from "@/lib/khidi/agrotrade";
import { syncDeliveries } from "@/lib/delivery/sync";
import { reconcilePendingBankPayments } from "@/lib/orders/service";
import { revalidateTag } from "next/cache";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { eq } from "drizzle-orm";
import { activatePairedCanonical, readPairedCanonicalCatalog, readPairedCanonicalPhoto } from "@/lib/khidi/showcase";
import { canonicalGalleryReady, prefetchCanonicalGalleries } from "@/lib/khidi/reviewed-media";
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
    const invalidate = () => revalidateTag("catalog", { expire: 0 });
    if (automaticCatalog()) {
      const result = await pollAgrotrade(invalidate);
      if (result.catalog === "retry" || result.catalog === "empty") {
        console.warn("Paired storefront awaiting catalog", result.catalog);
      }
    } else if (await importCatalog(undefined, true)) invalidate();
  } catch {
    console.error("Showcase refresh unavailable; keeping the local publication");
  }
}

// Prepare and acknowledge individual canonical galleries, never replace the whole catalog.
let canonicalCheckAfter = 0;
let canonicalRunning = false;
let lastActivationAttempt: string | undefined;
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
    const candidates=paired.input.source.products.filter(p=>p.visible && !p.canonical_active && p.canonical_gallery?.length);
    const start=candidates.findIndex(p=>p.id===lastActivationAttempt)+1;
    let attempted=0;
    for(let offset=0;offset<candidates.length && attempted<4;offset++) {
      const product=candidates[(start+offset)%candidates.length]!;
      if(!await canonicalGalleryReady(product)) continue;
      lastActivationAttempt=product.id;
      attempted++;
      // Hub rechecks the current plan and stores a durable activation. The webhook or
      // the regular one-minute fallback imports the new hybrid snapshot.
      await activatePairedCanonical(paired.binding,paired.storeKey,product);
    }
  } catch {
    console.error("Canonical photo preparation or handover unavailable; regular refresh remains active");
  } finally { canonicalRunning = false; }
}

/**
 * Retries queued / failed notifications. Call every minute from the server's cron:
 *   * * * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_TOKEN" https://rodo.ge/api/cron/notifications
 */
export async function POST(req: Request) {
  if (!hasBearer(req, "CRON_TOKEN")) return Response.json({ error: "unauthorized" }, { status: 401 });
  await Promise.all([syncDeliveries().catch(() => console.error("Shipment refresh unavailable")), refreshActiveShowcase(), refreshCanonicalPhotos(), reconcilePendingBankPayments().catch(() => console.error("BOG payment reconciliation unavailable")), reconcileShowcase().catch(() => console.error("Showcase reservation reconciliation unavailable")), purgeSearchSamples().catch(() => console.error("search retention unavailable")), purgeKhidiWebhookReceipts().catch(() => console.error("webhook receipt retention unavailable"))]);
  await Promise.all([
    processProductAlerts().catch(()=>console.error("Product alert check unavailable")),
    processReminders().catch(()=>console.error("Reminder check unavailable")),
  ]);
  return Response.json(await dispatch(undefined,100));
}
