import assert from "node:assert/strict";
import test from "node:test";
import { createHmac, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { getDb, schema } from "../../src/db";
import { seal } from "../../src/lib/khidi/credentials";
import { readPairedShowcase } from "../../src/lib/khidi/showcase";
import { importCatalog } from "../../src/lib/catalog/editorial";
import { readPublication } from "../../src/lib/catalog/published";
import { receiveKhidiWebhook, drainKhidiWebhooks, verifyKhidiWebhook } from "../../src/lib/khidi/webhook";
import type { Catalog } from "../../src/lib/catalog/types";

test("signed webhook receipts coalesce, reject cross-store events and survive an unavailable source", async t => {
  const secret = "a".repeat(64);
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file",
    SESSION_SECRET: "local-webhook-test-secret", KHIDI_WEBHOOK_SECRET: secret, KHIDI_WEBHOOK_STORE_KEY: "store-42" });
  const db = await getDb();
  const before = await readPublication();
  const binding = randomUUID(), bearer = "webhook-fixture-bearer";
  await db.insert(schema.khidiConnections).values({ storeId: "rodo", active: { id: binding, storeKey: "store-42",
    sealedBearer: seal(bearer, "rodo", binding + ":bearer") } });
  const data: Catalog = JSON.parse(await readFile("data/catalog.json", "utf8"));
  data.source = { kind: "khidi_api", mode: "showcase", transition: "canonical_v1", canonical_activated_ids: [], orders: "staff_reservation" };
  data.products = data.products.filter(p => p.visible).slice(0, 1);
  data.products[0].price = { currency: "GEL", base: 100, promo: null };
  data.products[0].availability = { status: "in_stock", available_to_sell: 3 };
  let fetches = 0, invalidations = 0, offline = false;
  const invalidate = () => { invalidations++; };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    fetches++;
    assert.equal(url, "https://api.khidi.app/api/v1/storefront/store-42/showcase?mode=hybrid");
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + bearer);
    return Response.json(data, { status: offline ? 503 : 200 });
  });
  const id = randomUUID(), second = randomUUID();
  function request(eventId = id, options: { key?: string; timestamp?: string; headerId?: string; type?: string; tamper?: boolean } = {}) {
    const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ id: eventId, schemaVersion: 1, type: options.type ?? "PRICE_CHANGED",
      occurredAt: new Date().toISOString(), data: { refresh: true, price: 1 } });
    const signature = "v1=" + createHmac("sha256", options.key ?? secret).update(timestamp + "." + body).digest("hex");
    assert.equal(verifyKhidiWebhook(secret, timestamp, Buffer.from(body), signature),
      !options.key && !options.timestamp);
    return new Request("https://rodo.ge/api/khidi/webhook", { method: "POST", body: options.tamper ? body + " " : body,
      headers: { "content-type": "application/json", "x-khidi-timestamp": timestamp, "x-khidi-event-id": options.headerId ?? eventId,
        "x-khidi-signature": signature } });
  }
  // Signed signals alone cannot activate the file-backed catalog.
  assert.equal((await receiveKhidiWebhook(request())).status, 204);
  assert.equal((await db.select().from(schema.khidiWebhookEvents)).length, 0);
  assert.deepEqual(await readPublication(), before);
  const preview = await readPairedShowcase();
  await importCatalog({ digest: preview.input.digest, version: before.generated_at, binding });
  const initial = await readPublication();
  assert.equal(initial.products[0].price.base, 100);
  assert.equal((await receiveKhidiWebhook(request(id, { key: "b".repeat(64) }))).status, 401);
  assert.equal((await receiveKhidiWebhook(request(id, { tamper: true }))).status, 401);
  assert.equal((await receiveKhidiWebhook(request(id, { timestamp: String(Math.floor(Date.now() / 1000) - 301) }))).status, 401);
  assert.equal((await receiveKhidiWebhook(request(id, { headerId: randomUUID() }))).status, 400);
  process.env.KHIDI_WEBHOOK_STORE_KEY = "different-store";
  assert.equal((await receiveKhidiWebhook(request())).status, 409);
  process.env.KHIDI_WEBHOOK_STORE_KEY = "store-42";
  assert.equal((await receiveKhidiWebhook(request(id, { type: "FULFILLMENT_STATUS_CHANGED" }))).status, 204);
  assert.equal((await db.select().from(schema.khidiWebhookEvents)).length, 0);
  const reads = fetches;
  assert.equal((await receiveKhidiWebhook(request())).status, 204);
  assert.equal((await receiveKhidiWebhook(request())).status, 204);
  assert.equal((await receiveKhidiWebhook(request(second, { type: "STOCK_CHANGED" }))).status, 204);
  assert.equal(fetches, reads);
  assert.equal((await db.select().from(schema.khidiWebhookEvents)).length, 2);
  offline = true;
  await assert.rejects(drainKhidiWebhooks(invalidate));
  assert.equal(invalidations, 0);
  assert.deepEqual(await readPublication(), initial);
  assert.ok((await db.select().from(schema.khidiWebhookEvents)).every(row => row.processedAt === null));
  offline = false;
  data.products[0].price.base = 125;
  data.products[0].availability.available_to_sell = 2;
  assert.equal(await drainKhidiWebhooks(invalidate), 2);
  assert.equal(fetches, reads + 2);
  assert.equal(invalidations, 1);
  assert.equal((await readPublication()).products[0].price.base, 125);
  assert.equal((await readPublication()).products[0].availability.available_to_sell, 2);
  assert.equal((await receiveKhidiWebhook(request())).status, 204);
  assert.equal(await drainKhidiWebhooks(invalidate), 0);
  assert.equal(fetches, reads + 2);
  // A distinct old event is only a signal; the current source is still authoritative.
  assert.equal((await receiveKhidiWebhook(request(randomUUID()))).status, 204);
  assert.equal(await drainKhidiWebhooks(invalidate), 1);
  assert.equal((await readPublication()).products[0].price.base, 125);
});
