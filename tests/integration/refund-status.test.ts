import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { syncDeliveries } from "../../src/lib/delivery/sync";
import type { ShipmentSnapshot } from "../../src/lib/delivery/shipment";
import { seal } from "../../src/lib/khidi/credentials";
import { applyPaymentResult } from "../../src/lib/orders/service";
import { paymentLabel } from "../../src/lib/orders/settlement";
import { customerOrderPresentation } from "../../src/lib/orders/presentation";

test("only completed unique Hub refunds totaling the actual capture settle a refund, including historical repairs", async t => {
  const storeId = "rodo", storeKey = "rodo-test", id = randomUUID();
  Object.assign(process.env, { STORE_ID:storeId, DATABASE_URL:"pglite:memory", CATALOG_SOURCE:"file",
    SESSION_SECRET:"refund-test-secret", EMAIL_TRANSPORT:"off", SMS_PROVIDER:"off" });
  const db = await getDb();
  const {orders, payments, orderEvents, notifications, showcaseCheckouts, khidiConnections} = schema;
  await db.insert(khidiConnections).values({ storeId, active:{id,storeKey,sealedBearer:seal("test",storeId,id+":bearer")} });
  const [order] = await db.insert(orders).values({ storeId, accessToken:randomUUID(), number:"R-999993", status:"cancelled",
    paymentMethod:"card",paymentStatus:"paid",customerName:"Test",customerEmail:"a@example.test",customerPhone:"+995599000000",
    subtotal:15000,deliveryFee:1500,total:16500,deliveryMethod:"delivery",khidiSyncedAt:new Date() }).returning();
  await db.insert(showcaseCheckouts).values({id:randomUUID(),orderId:order.id,fulfillmentId:randomUUID(),confirmBy:new Date(),
    storeId,storeKey,state:"accepted",fingerprint:"test"});
  const [captured] = await db.insert(payments).values({ orderId:order.id, method:"card", provider:"bog",amount:16500,status:"succeeded" }).returning();
  const a = {id:randomUUID(),revision:1,state:"requested" as const,amount:15000};
  const b = {id:randomUUID(),revision:1,state:"completed" as const,amount:1500};
  const paidBack = {...a,revision:2,state:"completed" as const};
  const snapshot: ShipmentSnapshot = {summary:"cancelled",shipments:[],refunds:[a]};
  t.mock.method(globalThis,"fetch",async (url:string, init:RequestInit) => {
    if (init.method==="GET" && url.includes("shipments=")) return Response.json(snapshot);
    assert.equal(JSON.parse(String(init.body)).action,"delivery_receipt");
    return Response.json({received:true});
  });
  const refresh = async (refunds: NonNullable<ShipmentSnapshot["refunds"]>) => {
    snapshot.refunds=refunds;
    await db.update(showcaseCheckouts).set({deliveryCheckedAt:null});
    await syncDeliveries();
    return (await db.select().from(orders).where(eq(orders.id,order.id)))[0];
  };
  const counts=async()=>[(await db.select().from(orderEvents).where(eq(orderEvents.type,"refund_completed"))).length,
    (await db.select().from(notifications)).length];
  assert.equal((await refresh([a])).paymentStatus,"paid");
  assert.equal((await refresh([paidBack,paidBack])).paymentStatus,"paid");
  const partial=await refresh([paidBack]);
  assert.equal(paymentLabel(partial),"partially_refunded");
  assert.match(customerOrderPresentation(partial).detail,/ნაწილი/);
  assert.equal((await refresh([paidBack,{...b,amount:1501}])).paymentStatus,"paid");
  assert.equal((await refresh([paidBack,{...b,state:"failed"}])).paymentStatus,"paid");
  // A stale change revision must invalidate the whole projection, including a new financial transition.
  const change = {id:randomUUID(),kind:"cancellation" as const,revision:2,state:"declined" as const};
  const [current] = await db.select().from(orders);
  await db.update(orders).set({shipmentSnapshot:{...current.shipmentSnapshot!,changes:[change]}});
  snapshot.changes=[{...change,revision:1}];
  assert.equal((await refresh([paidBack,{...b,revision:2}])).paymentStatus,"paid");
  snapshot.changes=[change];
  const full = await refresh([paidBack,{...b,revision:2}]);
  assert.equal(full.paymentStatus,"refunded");
  assert.equal(paymentLabel(full),"refunded");
  assert.match(customerOrderPresentation(full).detail,/დაბრუნება შესრულებულია/);
  assert.deepEqual(await counts(), [1,4]);
  for (const stale of [[a,b],[paidBack,{...b,revision:3,state:"failed" as const}],[paidBack,{...b,revision:2}]]) {
    const refreshed=await refresh(stale);
    assert.equal(refreshed.paymentStatus,"refunded");
    assert.deepEqual(refreshed.shipmentSnapshot,full.shipmentSnapshot);
  }
  assert.deepEqual(await counts(), [1,4]);
  for(const result of ["failed","succeeded"] as const) {
    const [attempt]=await db.insert(payments).values({orderId:order.id,method:"card",provider:"bog",amount:16500,status:"pending"}).returning();
    await applyPaymentResult(attempt.id,result);
    assert.equal((await db.select().from(orders))[0].paymentStatus,"refunded");
  }
  assert.deepEqual((await db.select().from(payments).where(eq(payments.id,captured.id)))[0],captured);
  assert.deepEqual(await counts(),[1,4]);
  // Simulate a historical order already carrying this snapshot at installation time.
  await db.update(orders).set({paymentStatus:"paid",paymentMethod:"installment"});
  assert.equal((await refresh([paidBack,{...b,revision:2}])).paymentStatus,"refunded");
  assert.deepEqual(await counts(),[2,4]);
});
