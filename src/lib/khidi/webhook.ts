import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { importCatalog } from "@/lib/catalog/editorial";

const events = schema.khidiWebhookEvents;
const maxBytes = 512 * 1024;
const catalogEvents = new Set([
  "PRODUCT_APPROVED", "PRODUCT_UPDATED", "PRODUCT_ARCHIVED", "LISTING_CHANGED",
  "PRICE_CHANGED", "STOCK_CHANGED", "ONLINE_AVAILABILITY_SET", "IMAGE_UPDATED",
  "IMAGE_PUBLICATION_CHANGED", "EVIDENCE_UPDATED", "CATALOG_FEEDBACK_SUBMITTED",
]);
const envelope = z.object({
  id: z.uuid(), schemaVersion: z.literal(1), type: z.string().max(100),
  occurredAt: z.iso.datetime(), data: z.record(z.string(), z.unknown()),
});

function configuration() {
  const secret = process.env.KHIDI_WEBHOOK_SECRET;
  const storeKey = process.env.KHIDI_WEBHOOK_STORE_KEY;
  return secret && /^[a-f0-9]{64}$/.test(secret) && storeKey && /^[a-z0-9-]{2,64}$/.test(storeKey)
    ? { secret, storeKey } : null;
}

export function verifyKhidiWebhook(secret: string, timestamp: string, body: Uint8Array, signature: string, now = Date.now()) {
  if (!/^\d{10,11}$/.test(timestamp) || Math.abs(now - Number(timestamp) * 1000) > 300_000 ||
      !/^v1=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = "v1=" + createHmac("sha256", secret).update(timestamp + ".").update(body).digest("hex");
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

async function readBody(req: Request) {
  const declared = req.headers.get("content-length");
  if (declared && Number(declared) > maxBytes) return null;
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, length);
  } finally { reader.releaseLock(); }
}

/** Persist only the event identity. The event body is never applied to public data. */
export async function receiveKhidiWebhook(req: Request): Promise<Response> {
  const config = configuration();
  if (!config) return new Response(null, { status: 503 });
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return new Response(null, { status: 415 });
  const timestamp = req.headers.get("x-khidi-timestamp") ?? "";
  const signature = req.headers.get("x-khidi-signature") ?? "";
  if (!/^\d{10,11}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp) * 1000) > 300_000 ||
      !/^v1=[a-f0-9]{64}$/.test(signature)) return new Response(null, { status: 401 });
  let body: Buffer | null;
  try { body = await readBody(req); } catch { return new Response(null, { status: 400 }); }
  if (!body) return new Response(null, { status: 413 });
  if (!verifyKhidiWebhook(config.secret, timestamp, body, signature)) return new Response(null, { status: 401 });
  let parsed: unknown;
  try { parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)); }
  catch { return new Response(null, { status: 400 }); }
  const event = envelope.safeParse(parsed);
  if (!event.success || event.data.id !== req.headers.get("x-khidi-event-id")) return new Response(null, { status: 400 });
  const db = await getDb(), storeId = getStore().id;
  const result = await db.transaction(async tx => {
    const [binding] = await tx.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
      .where(eq(schema.khidiConnections.storeId, storeId)).for("share");
    if (!binding?.active || binding.active.storeKey !== config.storeKey) return 409;
    if(event.data.type==="SHIPMENT_CHANGED"){
      const request=z.uuid().safeParse(event.data.data.fulfillmentRequestId);
      if(!request.success) return 400;
      const a=schema.showcaseCheckouts;
      await tx.update(a).set({deliveryCheckedAt:null}).where(and(eq(a.storeId,storeId),eq(a.storeKey,binding.active.storeKey),eq(a.fulfillmentId,request.data)));
      return 204;
    }
    if (!catalogEvents.has(event.data.type)) return 204; // order/status reconciliation retains its existing polling path
    const [catalog] = await tx.select({ pairedStoreKey: schema.storeCatalogs.pairedStoreKey })
      .from(schema.storeCatalogs).where(eq(schema.storeCatalogs.storeId, storeId));
    // A webhook cannot activate a catalog or select a different store.
    if (catalog?.pairedStoreKey !== binding.active.storeKey) return 204;
    await tx.insert(events).values({ storeId, bindingId: binding.active.id, eventId: event.data.id }).onConflictDoNothing();
    return 204;
  });
  return new Response(null, { status: result });
}

/** Called only by the authenticated local notifier. Keep pending receipts on any failure. */
let draining = false;
export async function drainKhidiWebhooks(invalidate: () => void) {
  const config = configuration();
  if (!config || draining) return 0;
  draining = true;
  try {
    const db = await getDb(), storeId = getStore().id;
    const [binding] = await db.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
      .where(eq(schema.khidiConnections.storeId, storeId));
    if (!binding?.active || binding.active.storeKey !== config.storeKey) return 0;
    const bindingId = binding.active.id;
    const scope = and(eq(events.storeId, storeId), eq(events.bindingId, bindingId));
    const pending = await db.select({ id: events.eventId }).from(events)
      .where(and(scope, isNull(events.processedAt))).orderBy(asc(events.receivedAt)).limit(500);
    if (!pending.length) return 0;
    const [catalog] = await db.select({ key: schema.storeCatalogs.pairedStoreKey,
      mode: sql<string>`${schema.storeCatalogs.source}->'source'->>'mode'` })
      .from(schema.storeCatalogs).where(eq(schema.storeCatalogs.storeId, storeId));
    if (catalog?.key !== config.storeKey || catalog.mode !== "showcase") return 0;
    await importCatalog(undefined, true);
    // Invalidate even after a no-op import: a previous attempt may have committed before losing its response.
    invalidate();
    await db.update(events).set({ processedAt: new Date() })
      .where(and(scope, isNull(events.processedAt), inArray(events.eventId, pending.map(row => row.id))));
    return pending.length;
  } finally { draining = false; }
}

export async function purgeKhidiWebhookReceipts() {
  const db = await getDb();
  await db.delete(events).where(and(eq(events.storeId, getStore().id), isNotNull(events.processedAt),
    lt(events.processedAt, new Date(Date.now() - 30 * 86400_000))));
}
