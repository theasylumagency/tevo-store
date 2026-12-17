import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and,eq } from "drizzle-orm";
import { submitDeliveryChange } from "../../src/app/actions/delivery-change";
import { getStore } from "../../src/config/store";
import { getDb,schema } from "../../src/db";
import { bootstrapCatalog } from "../../src/lib/catalog/bootstrap";
import { readPublication } from "../../src/lib/catalog/published";
import { seal } from "../../src/lib/khidi/credentials";
import { quotePublication } from "../../src/lib/orders/quote";
import { createOrder,getOrderForCustomer } from "../../src/lib/orders/service";
import { deliveryCharge } from "../../src/lib/delivery/tariff";
import { deliveryCancelled, shipmentTracking, type ShipmentSnapshot } from "../../src/lib/delivery/shipment";
import { syncDeliveries } from "../../src/lib/delivery/sync";
import { tariffFixture } from "../fixtures/delivery-tariff";

test("local cancellation immediately supersedes stale pickup instructions without changing shipping or refund history",()=>{
  const received: ShipmentSnapshot = {summary:"received",shipments:[]};
  const cancelled = {status:"cancelled",shipmentSnapshot:received};
  assert.equal(shipmentTracking(cancelled)?.summary,"cancelled");
  assert.equal(received.summary,"received");
  assert.equal(shipmentTracking({...cancelled,shipmentSnapshot:null}),null);
  assert.equal(deliveryCancelled({status:"new",shipmentSnapshot:{summary:"cancelled",shipments:[]}}),true);

  const states = ["preparing","transit","ready","delivered","collected","returning","returned","cancelled"] as const;
  const snapshot: ShipmentSnapshot = {summary:"part_ready",
    shipments:states.map(status=>({id:randomUUID(),revision:1,updated:new Date().toISOString(),status,
      issue:status==="transit"?"road":null,items:[{product:null,quantity:1}]})),
    refunds:[{id:randomUUID(),revision:1,amount:15000,state:"processing"}],
    cancellations:[{id:randomUUID(),product:null,quantity:1,amount:15000}]};
  const original = structuredClone(snapshot);
  const active = {status:"confirmed",shipmentSnapshot:snapshot};
  assert.equal(deliveryCancelled(active),false);
  assert.equal(shipmentTracking(active),snapshot);
  const view = shipmentTracking({...cancelled,shipmentSnapshot:snapshot})!;
  assert.equal(view.summary,"cancelled");
  assert.deepEqual(view.shipments.map(s=>s.status),[null,null,null,...states.slice(3)]);
  assert.equal(view.shipments[1].issue,null);
  assert.deepEqual(view.shipments[2].items,original.shipments[2].items);
  assert.deepEqual(view.refunds,original.refunds);
  assert.deepEqual(view.cancellations,original.cancellations);
  assert.deepEqual(snapshot,original);
});

test("discounted cart totals, frozen charges and branded delivery updates are isolated between the two stores",async t=>{
  Object.assign(process.env,{DATABASE_URL:"pglite:memory",CATALOG_SOURCE:"file",SESSION_SECRET:"test-delivery-order",
    PAYMENTS_MODE:"off",EMAIL_TRANSPORT:"off",SMS_PROVIDER:"off"});
  const db=await getDb();
  const receipts=new Map<string,string>();
  const shipment=randomUUID();
  let revision=1,productId="",addressId="",addressState:"approved"|"applied"="approved",completed=false;
  const acknowledged:string[]=[];
  const firstOrders:{number:string;token:string}[]=[];
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    const base="https://api.khidi.app/api/v1/storefront/"+getStore().id+"-fixture/showcase";
    assert.ok(String(url).startsWith(base));
    if(String(url)===base+"?delivery=tariff")return Response.json(tariffFixture(revision,revision===1?1500:2400));
    if(String(url).includes("?shipments="))return Response.json({summary:completed?"delivered":"received",shipments:completed?[{id:shipment,revision:3,status:"delivered",issue:null,
      updated:"2026-12-09T11:00:00.000Z",items:[{product:productId,quantity:1}]}]:[],refunds:[],changes:addressId?[{id:addressId,revision:addressState==="approved"?2:3,kind:"address",state:addressState}]:[]});
    const cmd=JSON.parse(String(init.body));
    if(cmd.action==="delivery_receipt")return Response.json({received:true});
    if(cmd.action==="request_change"){addressId=cmd.id;return Response.json({id:addressId});}
    if(cmd.action==="address_applied"){assert.equal(cmd.id,addressId);acknowledged.push(cmd.id);addressState="applied";return Response.json({applied:true});}
    if(cmd.action==="status")return Response.json({status:"REQUESTED"});
    assert.equal(cmd.action,"reserve");
    const key=new Headers(init.headers).get("idempotency-key")!;
    if(!receipts.has(key))receipts.set(key,randomUUID());
    return Response.json({status:"REQUESTED",fulfillmentRequestId:receipts.get(key)});
  });
  for(const brand of ["rodo","agrotrade"]){
    process.env.STORE_ID=brand;
    process.env.PUBLIC_BASE_URL="https://"+brand+".example";
    revision=1;addressId="";addressState="approved";completed=false;
    await bootstrapCatalog(db);
    const store=getStore(),catalog=await readPublication();
    assert.equal(store.id,brand);
    const product=catalog.products[0];
    productId=product.id;
    product.visible=true;
    product.availability={status:"in_stock",available_to_sell:5};
    product.price={currency:"GEL",base:350,promo:299.99};
    catalog.source={kind:"khidi_api",mode:"showcase",orders:"staff_reservation"};
    const lines=[{productId,qty:1}];
    let quote=quotePublication(lines,catalog,tariffFixture());
    assert.deepEqual([quote.subtotal,quote.deliveryFee,quote.total],[29999,1500,31499]);
    product.price.promo=300;
    quote=quotePublication(lines,catalog,tariffFixture());
    assert.deepEqual([quote.subtotal,quote.deliveryFee,quote.total],[30000,0,30000]);
    assert.equal(deliveryCharge(tariffFixture(),29999,"pickup"),0);
    product.price.promo=299.99;
    const key=brand+"-fixture",binding=randomUUID();
    await db.insert(schema.khidiConnections).values({storeId:brand,active:{id:binding,storeKey:key,sealedBearer:seal("local-fixture",brand,binding+":bearer")}});
    await db.update(schema.storeCatalogs).set({published:catalog,pairedStoreKey:key}).where(eq(schema.storeCatalogs.storeId,brand));
    const input={name:"სატესტო",phone:"+995599000000",email:"fixture@example.test",termsVersion:store.termsVersion,
      checkoutId:randomUUID(),items:lines,displayedPrices:{[productId]:29999},paymentMethod:"cash" as const,deliveryMethod:"delivery" as const,
      displayedTariffRevision:1,displayedDeliveryFee:1500,region:"თბილისი",city:"თბილისი",address:"სატესტო"};
    const {order}=await createOrder(input);
    firstOrders.push({number:order.number!,token:order.accessToken});
    assert.equal(order.total,31499);
    revision=2;
    await assert.rejects(createOrder({...input,checkoutId:randomUUID()}),/cart_changed/);
    assert.equal((await getOrderForCustomer(order.number!,order.accessToken,false))?.order.deliveryFee,1500);
    const form=new FormData();
    for(const [name,value] of Object.entries({id:randomUUID(),number:order.number!,kind:"address",note:"სატესტო შესწორება",region:"თბილისი",city:"თბილისი",address:"მეორე მისამართი"}))form.set(name,value);
    await submitDeliveryChange("customer",order.accessToken,"",form);
    assert.ok(addressId);
    assert.equal((await getOrderForCustomer(order.number!,order.accessToken,false))?.order.address,"სატესტო");
    await syncDeliveries();
    assert.ok(acknowledged.includes(addressId));
    assert.equal((await getOrderForCustomer(order.number!,order.accessToken,false))?.order.address,"მეორე მისამართი");
    completed=true;
    await db.update(schema.showcaseCheckouts).set({deliveryCheckedAt:null}).where(eq(schema.showcaseCheckouts.orderId,order.id));
    await syncDeliveries();
    await db.update(schema.showcaseCheckouts).set({deliveryCheckedAt:null}).where(eq(schema.showcaseCheckouts.orderId,order.id));
    await syncDeliveries();
    const notices=await db.select().from(schema.notifications).where(and(eq(schema.notifications.orderId,order.id),eq(schema.notifications.event,"shipment")));
    assert.equal(notices.length,1);
    assert.ok(notices[0].subject?.startsWith((brand==="rodo"?"RODO":"აგროთრეიდი")+" · "));
    assert.ok(notices[0].html?.includes(brand+".example"));
    assert.equal(notices[0].html?.split(order.accessToken).length,2);
    assert.equal((await getOrderForCustomer(order.number!,order.accessToken,false))?.order.status,"completed");

    // A form opened before cancellation must not reach Khidi, even while the last poll says received.
    revision=1;completed=false;addressId="";
    const {order:stale}=await createOrder({...input,checkoutId:randomUUID()});
    form.set("id",randomUUID());
    form.set("number",stale.number!);
    await db.update(schema.orders).set({status:"cancelled",shipmentSnapshot:{summary:"received",shipments:[]}})
      .where(eq(schema.orders.id,stale.id));
    assert.equal(await submitDeliveryChange("customer",stale.accessToken,"",form),"გაუქმებული შეკვეთის შეცვლა შეუძლებელია.");
    assert.equal(addressId,"");
  }
  assert.equal(await getOrderForCustomer(firstOrders[0].number,firstOrders[0].token,false),null);
});
