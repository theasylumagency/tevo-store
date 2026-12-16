import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { syncDeliveries } from "../../src/lib/delivery/sync";
import { seal } from "../../src/lib/khidi/credentials";

test("Khidi receives all order email counts once per change, including pre-shipment and retried mail", async t => {
  Object.assign(process.env, { STORE_ID:"rodo", DATABASE_URL:"pglite:memory", CATALOG_SOURCE:"file",
    SESSION_SECRET:"local-receipts-fixture", EMAIL_TRANSPORT:"off", SMS_PROVIDER:"off" });
  const db=await getDb();
  const {orders,showcaseCheckouts,notifications,khidiConnections}=schema;
  const storeId="rodo",storeKey="rodo-fixture",binding=randomUUID();
  await db.insert(khidiConnections).values({storeId,active:{id:binding,storeKey,
    sealedBearer:seal("fixture",storeId,binding+":bearer")}});
  const details={storeId,accessToken:randomUUID(),customerName:"Local",customerPhone:"+995599000000",
    deliveryMethod:"delivery",paymentMethod:"cash",paymentStatus:"unpaid",status:"cancelled",
    subtotal:15000,total:16500,deliveryFee:1500};
  const [order,other,card]=await db.insert(orders).values([
    {...details,number:"R-100001"},{...details,storeId:"agrotrade",number:"AT-100002"},
    {...details,status:"new",bankStoreKey:storeKey,paymentMethod:"card",paymentStatus:"paid",number:"R-100003"}
  ]).returning();
  const checkout={storeId,storeKey,state:"accepted",fingerprint:"test",confirmBy:new Date()};
  const cashRequest=randomUUID(),cardRequest=randomUUID();
  await db.insert(showcaseCheckouts).values([
    {...checkout,id:randomUUID(),orderId:order.id,fulfillmentId:cashRequest},
    {...checkout,id:randomUUID(),orderId:other.id,fulfillmentId:randomUUID()},
    {...checkout,id:randomUUID(),orderId:card.id,fulfillmentId:cardRequest}
  ]);
  const entry={orderId:order.id,channel:"email",audience:"customer",event:"order_created",
    recipient:"buyer@example.test",body:"private",status:"sent"};
  await db.insert(notifications).values([
    {...entry,dedupeKey:"acceptance"},{...entry,dedupeKey:"status",event:"status_changed"},
    {...entry,dedupeKey:"sms",channel:"sms"},{...entry,dedupeKey:"telegram",channel:"telegram"},
    {...entry,dedupeKey:"diagnostic",orderId:null},{...entry,dedupeKey:"foreign",orderId:other.id},
    {...entry,dedupeKey:"payment",orderId:card.id,event:"payment_succeeded"}
  ]);
  const initialRows=await db.select().from(notifications).orderBy(notifications.id);
  const posts:Array<Record<string,unknown>>=[];
  let fail=false,delay=false;
  const pending=Promise.withResolvers<void>(),resume=Promise.withResolvers<void>();
  t.mock.method(globalThis,"fetch", async (url:string,init:RequestInit)=>{
    const request=new URL(url).searchParams.get("shipments");
    if(request) return Response.json({summary:request===cashRequest?"cancelled":"received",shipments:[]});
    posts.push(JSON.parse(String(init.body)));
    if(fail) return Response.json({received:false});
    if(delay) { delay=false; pending.resolve(); await resume.promise; }
    return Response.json({received:true});
  });
  const reset=()=>db.update(showcaseCheckouts).set({deliveryCheckedAt:null}).where(eq(showcaseCheckouts.orderId,order.id));
  const check=async()=>{await reset();await syncDeliveries();};
  const counts=async()=> (await db.select().from(showcaseCheckouts).where(eq(showcaseCheckouts.orderId,order.id)))[0].emailReceipt;
  const expected={sent:2,queued:0,skipped:0,failed:0};
  await Promise.all([syncDeliveries(),syncDeliveries()]);
  assert.equal(posts.length,2);
  for (const request of [cashRequest,cardRequest]) {
    const post=posts.find(p=>p.request===request)!;
    assert.ok(Number.isFinite(Date.parse(String(post.observed))));
    assert.deepEqual(post,{action:"delivery_receipt",request,observed:post.observed,...expected,sent:request===cashRequest?2:1});
  }
  assert.deepEqual(await counts(),expected);
  await check();
  assert.equal(posts.length,2);
  assert.deepEqual(await db.select().from(notifications).orderBy(notifications.id),initialRows);

  await db.insert(notifications).values([
    {...entry,dedupeKey:"staff",audience:"staff",status:"queued"},
    {...entry,dedupeKey:"dispatch",status:"sending"},
    {...entry,dedupeKey:"expired",status:"skipped"},
    {...entry,dedupeKey:"retry",status:"failed",event:"shipment",
      shipmentMeta:{shipment:randomUUID(),revision:1,exception:false}}
  ]);
  const mixed={sent:2,queued:2,skipped:1,failed:1};
  await check();
  assert.deepEqual(await counts(),mixed);
  const retry=(status:string)=>db.update(notifications).set({status}).where(eq(notifications.dedupeKey,"retry"));
  // A lost acknowledgement must be retried even if the totals return to the preceding values.
  fail=true;
  await retry("sending");await check();
  assert.equal(await counts(),null);
  fail=false;
  await retry("failed");await check();
  assert.deepEqual(await counts(),mixed);
  assert.equal(posts.length,5);
  // A slow reply must not replace a more recent acknowledged snapshot.
  delay=true;
  await retry("sending");
  const older=check();
  await pending.promise;
  try {
    await retry("sent");await check();
  } finally {
    resume.resolve();await older;
  }
  assert.deepEqual(await counts(),{...mixed,failed:0,sent:3});
  await check();
  assert.equal(posts.length,7);
});
