import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { deliveryDestination, syncDeliveries } from "../../src/lib/delivery/sync";
import type { ShipmentSnapshot } from "../../src/lib/delivery/shipment";
import { seal } from "../../src/lib/khidi/credentials";

test("buyer mail follows live pickup and courier states, preserving staff events and private links", async t => {
  const storeId="rodo",storeKey="rodo-notices",id=randomUUID();
  Object.assign(process.env,{STORE_ID:storeId,DATABASE_URL:"pglite:memory",CATALOG_SOURCE:"file",
    SESSION_SECRET:"local-delivery-notices",EMAIL_TRANSPORT:"off",SMS_PROVIDER:"off",PUBLIC_BASE_URL:"https://rodo.example"});
  const db=await getDb();
  const {orders,orderItems,notifications,showcaseCheckouts,khidiConnections}=schema;
  await db.insert(khidiConnections).values({storeId,active:{id,storeKey,sealedBearer:seal("test",storeId,id+":bearer")}});
  let snapshot:ShipmentSnapshot;
  t.mock.method(globalThis,"fetch",async(url:string, init:RequestInit)=>{
    if(init.method==="GET" && url.includes("shipments="))return Response.json(snapshot);
    assert.equal(JSON.parse(String(init.body)).action,"delivery_receipt");
    return Response.json({received:true});
  });
  for(const pickup of [true,false]){
    const point={id:randomUUID(),name:"თბილისის საწყობი",address:"წერეთლის 147",hours:"10–18"};
    const [order]=await db.insert(orders).values({storeId,accessToken:randomUUID(),number:pickup?"R-310001":"R-310002",
      paymentMethod:"cash",paymentStatus:"unpaid",customerName:"Test",customerEmail:"local@example.test",customerPhone:"+995599000000",
      subtotal:15000,deliveryFee:pickup?0:1500,total:pickup?15000:16500,status:"confirmed",
      deliveryMethod:pickup?"pickup":"delivery",pickupPoint:pickup?point:null}).returning();
    await db.insert(orderItems).values(["a","b"].map(slug=>({orderId:order.id,productId:slug,slug,name:slug+" & test",quantity:1,unitPrice:7500,lineTotal:7500})));
    await db.insert(showcaseCheckouts).values({id:randomUUID(),orderId:order.id,fulfillmentId:randomUUID(),
      confirmBy:new Date(),storeId,storeKey,state:"accepted",fingerprint:"test"});
    type Parcel=ShipmentSnapshot["shipments"][number];
    const ids=[randomUUID(),randomUUID()];
    const parcel=(i:number,revision:number,status:Parcel["status"],issue:Parcel["issue"]=null):Parcel=>({
      id:ids[i],revision,status,issue,updated:new Date().toISOString(),items:[{product:i?"b":"a",quantity:1}]});
    const refresh=async(summary:ShipmentSnapshot["summary"],...shipments:Parcel[])=>{
      snapshot={summary,shipments};
      await db.update(showcaseCheckouts).set({deliveryCheckedAt:null}).where(eq(showcaseCheckouts.orderId,order.id));
      await syncDeliveries();
      return db.select().from(notifications).where(and(eq(notifications.orderId,order.id),
        eq(notifications.audience,"customer"),eq(notifications.channel,"email"))).orderBy(notifications.id);
    };
    const [start]=await refresh("preparing",parcel(0,1,"preparing"),parcel(1,1,"preparing"));
    assert.match(start.body,pickup?/მოსვლამდე დაელოდეთ/:/გამოსაგზავნად/);
    const active=pickup?"ready":"transit";
    const [,partial]=await refresh(pickup?"part_ready":"part_transit",parcel(0,2,active),parcel(1,1,"preparing"));
    assert.match(partial.subject!,/შეკვეთის ნაწილი/);
    assert.match(partial.body,/a & test/);
    assert.doesNotMatch(partial.body,/b & test|გადახდა/);
    assert.equal(await deliveryDestination(start),null);
    assert.equal(await deliveryDestination(partial),order.customerEmail);
    const [,,issue]=await refresh(active,parcel(0,2,active),parcel(1,2,active,pickup?"other":"address"));
    assert.match(issue.body,pickup?/საწყობში მისვლამდე დაგვიკავშირდეთ/:/მისამართის დასაზუსტებლად დაგვიკავშირდეთ/);
    assert.doesNotMatch(issue.body,/მზადაა გასატანად/);
    const released=await refresh(active,parcel(0,2,active),parcel(1,3,active));
    assert.equal(released.length,4);
    const full=released[3];
    assert.equal(await deliveryDestination(partial),null);
    assert.equal(await deliveryDestination(issue),null);
    assert.equal(await deliveryDestination(full),order.customerEmail);
    assert.equal(await deliveryDestination({...full,recipient:"old@example.test"}),null);
    assert.match(full.subject!,pickup?/შეკვეთა მზადაა გასატანად/:/შეკვეთა გზაშია/);
    assert.match(full.html!,/a &amp; test/);
    assert.match(full.html!,/b &amp; test/);
    assert.equal(full.html!.split(order.accessToken).length,2);
    if(pickup){
      assert.match(full.body,/შეგვითანხმოთ გატანის დრო/);
      assert.equal(full.body.split(point.name).length,2);
      assert.ok(full.body.includes(point.address));
      assert.ok(full.body.includes(point.hours));
    }else assert.doesNotMatch(full.body,/საწყობი|გატანისას/);
    assert.equal((await refresh(active,parcel(0,3,active),parcel(1,3,active))).length,4);
    assert.equal(await deliveryDestination(full),order.customerEmail);
    const done=pickup?"collected":"delivered";
    const [,,,,first]=await refresh(pickup?"part_collected":"part_delivered",parcel(0,4,done),parcel(1,3,active));
    assert.equal(await deliveryDestination(full),null);
    const finished=await refresh(done,parcel(0,4,done),parcel(1,4,done));
    assert.equal(finished.length,6);
    assert.equal(await deliveryDestination(first),null);
    assert.equal(await deliveryDestination(finished[5]),order.customerEmail);
    assert.match(finished[5].body,pickup?/შეკვეთა გატანილია/:/შეკვეთა ჩაბარებულია/);
    assert.doesNotMatch(finished[5].body,/გადახდ|მოსვლამდე|დაელოდეთ/);
  }
});
