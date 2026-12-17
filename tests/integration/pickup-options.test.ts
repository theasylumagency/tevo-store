import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getStore } from "../../src/config/store";
import { purchaseConditions } from "../../src/content/purchase-documents";
import { getDb, schema } from "../../src/db";
import { readPublication } from "../../src/lib/catalog/published";
import { seal } from "../../src/lib/khidi/credentials";
import { deliveryOptions } from "../../src/lib/delivery/pickup";
import { quoteCart } from "../../src/lib/orders/quote";
import { createOrder, getOrderDocument } from "../../src/lib/orders/service";
import { buildMessages } from "../../src/lib/messaging/templates";
import { tariffFixture, pickupId } from "../fixtures/delivery-tariff";

test("a stale pickup draft cannot select a different warehouse or turn an outage into free collection", () => {
  const tariff = tariffFixture();
  const noPoints = { ...tariff, pickupPoints: [] };
  const stale = deliveryOptions(["delivery","pickup"], {tariff:noPoints}, "pickup", pickupId);
  assert.deepEqual(stale.methods, ["delivery"]);
  assert.equal(stale.selected, "delivery");
  assert.equal(stale.pointId, "");
  assert.equal(stale.pickupUnavailable, true);
  assert.equal(deliveryOptions(["pickup"], {tariff:noPoints}).selected, undefined);
  assert.equal(deliveryOptions(["pickup"], {tariff:null}).selected, undefined);
  assert.equal(deliveryOptions(["pickup"], null).selected, undefined);
  assert.equal(deliveryOptions(["pickup"], {tariff:null, localPickup:true}).selected, "pickup");
  assert.equal(deliveryOptions(["pickup"], {tariff:noPoints, localPickup:true}).selected, undefined);
  assert.equal(deliveryOptions(["delivery"], {tariff}, "pickup").selected, "delivery");
  const removed = deliveryOptions(["pickup"], {tariff}, "pickup", randomUUID());
  assert.equal(removed.needsPoint, true);
  assert.equal(removed.pointId, "");
  assert.equal(deliveryOptions(["pickup"], {tariff}, "pickup", pickupId).needsPoint, false);
});

test("paired checkout rechecks published pickup locations before reserving, standalone pickup remains available", async t => {
  Object.assign(process.env, { STORE_ID:"rodo", DATABASE_URL:"pglite:memory", CATALOG_SOURCE:"file",
    SESSION_SECRET:"local-pickup-fixture-secret", PAYMENTS_MODE:"off", EMAIL_TRANSPORT:"off", SMS_PROVIDER:"off" });
  const db = await getDb();
  const store = getStore();
  const contact = { ...store.contact, pickupAddress:"ძველი საწყობი", serviceAddress:"სერვისის მისამართი" };
  const legal = { ...store.legal, legalAddress:"იურიდიული მისამართი 42" };
  await db.insert(schema.storeSettings).values({ storeId:store.id, data:{ contact, legal } });
  assert.match(purchaseConditions({ ...store, contact, legal }, { localPickup:true }), /საწყობი \(თვითგატანა\): ძველი საწყობი/);
  const catalog = await readPublication();
  const item = catalog.products[0];
  item.visible = true;
  item.availability = { status:"in_stock", available_to_sell:5 };
  item.price = { currency:"GEL", base:150, promo:null };
  const where = eq(schema.storeCatalogs.storeId, "rodo");
  await db.update(schema.storeCatalogs).set({ published:catalog }).where(where);
  const items = [{ productId:item.id, qty:1 }];
  assert.equal((await quoteCart(items)).localPickup, true);
  const storeKey = "rodo-fixture", id = randomUUID();
  await db.insert(schema.khidiConnections).values({ storeId:"rodo", active:{
    id, storeKey, sealedBearer:seal("fixture", "rodo", id + ":bearer"),
  }});
  let response: ReturnType<typeof tariffFixture> | null = null;
  let reservations = 0;
  t.mock.method(globalThis,"fetch",async (url:string, init:RequestInit) => {
    if (String(url).endsWith("?delivery=tariff")) return response ? Response.json(response) : new Response("", {status:503});
    const command = JSON.parse(String(init.body));
    if (command.action === "status") return Response.json({ status:"REQUESTED" });
    assert.equal(command.action, "reserve");
    reservations++;
    return Response.json({status:"REQUESTED", fulfillmentRequestId:randomUUID()});
  });
  const submit = (point?:string, revision=1) => createOrder({
    name:"სატესტო", phone:"+995599000000", termsVersion:store.termsVersion, paymentMethod:"cash",
    checkoutId:randomUUID(), items, displayedPrices:{[item.id]:15000}, deliveryMethod:"pickup",
    pickupId:point, address:"წინა საკურიერო მისამართი", displayedTariffRevision:revision, displayedDeliveryFee:0,
  });
  assert.equal((await quoteCart(items)).localPickup, false);
  await assert.rejects(submit(), /delivery_unconfirmed/);
  catalog.source = { kind:"khidi_api", mode:"showcase", orders:"staff_reservation" };
  await db.update(schema.storeCatalogs).set({published:catalog, pairedStoreKey:storeKey}).where(where);
  response = { ...tariffFixture(), pickupPoints:[] };
  const quote = await quoteCart(items);
  assert.equal(quote.deliveryFee, 1500);
  assert.deepEqual(deliveryOptions(["delivery","pickup"], quote).methods, ["delivery"]);
  await assert.rejects(submit(pickupId), /cart_changed/);
  response = tariffFixture(2);
  response.pickupPoints.unshift({id:randomUUID(),name:"სხვა საწყობი",address:"სხვა ქუჩა",hours:"10–16"});
  await assert.rejects(submit(pickupId, 1), /cart_changed/);
  await assert.rejects(submit(randomUUID(), 2), /cart_changed/);
  assert.equal(reservations, 0);
  const { order } = await submit(pickupId, 2);
  assert.equal(reservations, 1);
  assert.equal(order.deliveryFee, 0);
  assert.equal(order.pickupPoint?.id, pickupId);
  const document = await getOrderDocument(order.id);
  assert.ok(document);
  const [email] = buildMessages("order_created", { ...order, customerEmail:"shopper@example.test" }, [],
    store, { emails:[], telegram:[] }, document);
  for (const content of [document, email.body, email.html!]) {
    assert.equal(content.split("სატესტო საწყობი · სატესტო მისამართი · 10–18").length, 2);
    assert.doesNotMatch(content, /საწყობი \(თვითგატანა\)|სხვა საწყობი|წინა საკურიერო მისამართი|უფასო მიწოდების ზღვარი/);
    assert.match(content, /იურიდიული მისამართი 42/);
    assert.match(content, /სერვისის მისამართი/);
  }
  await db.update(schema.storeSettings).set({ data:{} }).where(eq(schema.storeSettings.storeId, store.id));
  assert.equal(await getOrderDocument(order.id), document);
});
