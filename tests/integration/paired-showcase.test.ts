import { pickupId,tariffFixture } from "../fixtures/delivery-tariff";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { getDb, schema } from "../../src/db";
import { seal } from "../../src/lib/khidi/credentials";
import { readPairedShowcase, readPairedCanonicalCatalog, readPairedCanonicalPhoto } from "../../src/lib/khidi/showcase";
import { compareCanonicalCatalog } from "../../src/lib/khidi/catalog-readiness";
import { importCatalog } from "../../src/lib/catalog/editorial";
import { readPublication } from "../../src/lib/catalog/published";
import { checkoutReceipt, expireDueShowcaseHolds, reconcileShowcase } from "../../src/lib/orders/showcase";
import { quotePublication } from "../../src/lib/orders/quote";
import { changeStatus, createOrder } from "../../src/lib/orders/service";
import type { Catalog } from "../../src/lib/catalog/types";

test("preview, select and refresh the paired historical catalog without creating orders", async t => {
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file",
    SESSION_SECRET: "local-showcase-test-secret" });
  const db = await getDb();
  const before = await readPublication();
  assert.equal(await importCatalog(undefined, true), false);
  await assert.rejects(readPairedShowcase());
  const id = randomUUID(), bearer = "local-showcase-fixture";
  await db.insert(schema.khidiConnections).values({ storeId: "rodo", active: { id, storeKey: "store-42",
    sealedBearer: seal(bearer, "rodo", id + ":bearer") } });
  const data: Catalog = JSON.parse(await readFile("data/catalog.json","utf8"));
  data.source = { kind: "khidi_api", mode: "showcase", transition: "canonical_v1", canonical_activated_ids: [] };
  data.products = data.products.filter(p => p.visible).slice(0,2);
  data.products[0].kit = ["საბურავი"];
  data.products[0].editorial_links = [{kind:"compare", product_id:data.products[1].id}];
  data.products[0].photo_selection_pending = true;
  data.products[0].specs = [{ key:"power_hp", label:"სიმძლავრე", value:"8 ცხ.ძ.", source:"editorial" }];
  let status = 200, available = 1, loseReply = true, expired = false;
  const holds = new Map<string, string>();
  let canonicalProducts: Catalog["products"] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if(String(url).endsWith("?payments=routing")) return Response.json({revision:0,card:"auto",applePay:"bog",googlePay:"bog",bogInstallment:true,tbcInstallment:true});
    if(String(url).endsWith("?delivery=tariff")) return Response.json(tariffFixture());
    if (url.includes("/catalog?")) {
      assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + bearer);
      assert.equal(init.redirect,"error");
      assert.equal(url,"https://api.khidi.app/api/v1/storefront/store-42/catalog?product=p-"+"a".repeat(32)+"&photo="+"b".repeat(64));
      return new Response("test");
    }
    assert.ok(["https://api.khidi.app/api/v1/storefront/store-42/showcase", "https://api.khidi.app/api/v1/storefront/store-42/showcase?mode=hybrid", "https://api.khidi.app/api/v1/storefront/store-42/catalog"].includes(url));
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + bearer);
    assert.equal(init.redirect, "error");
    if (init.method === "POST") {
      const key = new Headers(init.headers).get("Idempotency-Key")!;
      const body = JSON.parse(String(init.body));
      assert.doesNotMatch(String(init.body), /599000000|customer|address|phone|checkoutId/);
      if (body.action === "expire_due") { expired = true; available = 1; return Response.json({checked: 1}); }
      if (body.action === "reserve") {
        if (!holds.has(key)) {
          if (!available) return Response.json({error:"PRECONDITION_FAILED"}, {status:409});
          available--;
          holds.set(key, randomUUID());
        }
        if (loseReply) { loseReply = false; throw new Error("reply lost after reservation"); }
        return Response.json({ status: "REQUESTED", fulfillmentRequestId: holds.get(key) });
      }
      if (body.action === "cancel") { available++; return Response.json({ status: "CANCELLED" }); }
      return Response.json({status: expired ? "CANCELLED" : "REQUESTED"});
    }
    if (url.endsWith("/catalog")) return Response.json({ ...data, source: { kind: "khidi_api" }, products: canonicalProducts }, { status });
    return Response.json(data, { status });
  });
  const selected = await readPairedShowcase();
  assert.deepEqual(await readPublication(), before);
  const preview = { version: before.generated_at, digest: selected.input.digest, binding: id };
  await assert.rejects(importCatalog({ ...preview, binding: randomUUID() }));
  await assert.rejects(importCatalog({ ...preview, version: "stale" }));
  data.products[0].description = "changed since preview";
  await assert.rejects(importCatalog(preview));
  const fresh = await readPairedShowcase();
  assert.equal(await importCatalog({ ...preview, digest: fresh.input.digest }), true);
  const active = await readPublication();
  const canonical = await readPairedCanonicalCatalog();
  assert.equal(canonical.binding, id);
  const report = compareCanonicalCatalog(active, canonical.input.source, new Set());
  assert.equal(report.activeCount, 2);
  assert.equal(report.canonicalCount, 0);
  assert.equal(report.absent.length, 2);
  const nativeId = "p-"+"a".repeat(32), digest = "b".repeat(64);
  canonicalProducts = [{...data.products[0], id:nativeId, legacy_wp_id:null,
    canonical_gallery:[{file:"canonical/"+digest+".webp",role:"main",position:1,width:1600}]}];
  const expanded = await readPairedCanonicalCatalog();
  const readiness = compareCanonicalCatalog(active,expanded.input.source,new Set(["canonical/"+digest+".webp"]));
  assert.equal(readiness.nativeCount,1);
  assert.equal(readiness.added[0].id,nativeId);
  assert.equal(readiness.slugConflicts[0].id,nativeId);
  assert.equal(readiness.missingDeliveryPlan.length,0);
  assert.equal(readiness.missingMain.length,0);
  assert.equal((await readPairedCanonicalPhoto(id,"store-42",nativeId,digest)).status,200);
  await assert.rejects(readPairedCanonicalPhoto(randomUUID(),"store-42",nativeId,digest));
  assert.deepEqual(await readPublication(),active);
  assert.deepEqual(await readPublication(), active);
  assert.equal(active.source.mode, "showcase");
  assert.equal(active.products.length, 2);
  assert.deepEqual(active.products[0].kit, ["საბურავი"]);
  assert.deepEqual(active.products[0].editorial_links, data.products[0].editorial_links);
  assert.deepEqual(active.products[0].specs, data.products[0].specs);
  assert.equal(active.products[0].photo_selection_pending, true);
  assert.deepEqual(active.products[0].relations, data.products[0].relations);
  await assert.rejects(createOrder({ items: [{ productId: data.products[0].id, qty: 1 }], name: "test", phone: "599000000",
    paymentMethod: "cash", pickupId,deliveryMethod: "pickup", termsVersion: "test" }), /stock_unconfirmed/);
  assert.equal((await db.select().from(schema.orders)).length, 0);
  assert.equal(await importCatalog(undefined, true), false);
  status = 503;
  await assert.rejects(importCatalog());
  assert.deepEqual(await readPublication(), active);
  status = 200;
  data.products[0].availability.status = "in_stock";
  await assert.rejects(importCatalog());
  assert.deepEqual(await readPublication(), active);
  data.products.shift();
  assert.equal(await importCatalog(), true);
  assert.equal((await readPublication()).products.length, 1);
  data.source.orders = "staff_reservation";
  const product = data.products[0];
  product.price = {currency: "GEL", base: 100, promo: null};
  product.availability = {status: "in_stock", available_to_sell: 1};
  await importCatalog();
  const quote = quotePublication([{productId:product.id, qty:3}], await readPublication());
  assert.equal(quote.lines[0].qty, 1);
  assert.equal(quote.problems[0].kind, "qty_clamped");
  const input = { checkoutId: randomUUID(), items: [{productId:product.id, qty:1}], displayedPrices:{[product.id]:10000},
    name:"sample", phone:"599000000", pickupId,deliveryMethod:"pickup" as const, paymentMethod:"cash" as const, termsVersion:"v1" };
  await assert.rejects(createOrder(input), /pending/);
  assert.equal((await db.select().from(schema.orders)).length, 0);
  const first = await createOrder(input);
  assert.equal((await createOrder(input)).order.id, first.order.id);
  assert.equal(holds.size, 1);
  assert.equal(holds.has(input.checkoutId), false);
  assert.equal((await checkoutReceipt(input.checkoutId)).url, first.redirectUrl);
  await assert.rejects(createOrder({...input, phone:"599000001"}), /changed/);
  await assert.rejects(createOrder({...input, checkoutId:randomUUID()}), /declined/);
  assert.equal((await db.select().from(schema.orders)).length, 1);
  await changeStatus(first.order.number!, "cancelled", null);
  assert.equal(available, 1);
  const next = await createOrder({...input, checkoutId:randomUUID()});
  assert.equal(available, 0);
  await expireDueShowcaseHolds();
  await reconcileShowcase();
  assert.equal(available, 1);
  assert.equal((await db.select().from(schema.orders)).find(o => o.id === next.order.id)?.status, "cancelled");
});
