import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { GET } from "../../src/app/api/delivery/destinations/route";
import { submitDeliveryChange } from "../../src/app/actions/delivery-change";
import { getStore } from "../../src/config/store";
import { getDb, schema } from "../../src/db";
import { bootstrapCatalog } from "../../src/lib/catalog/bootstrap";
import { readPublication } from "../../src/lib/catalog/published";
import { deliveryCharge, type DeliveryTariff } from "../../src/lib/delivery/tariff";
import { seal } from "../../src/lib/khidi/credentials";
import { createOrder, getOrderDocument, getOrderForCustomer, unsyncedOrders } from "../../src/lib/orders/service";
import { createPurchaseRequest, newRequestToken } from "../../src/lib/requests/service";
import { issueOffer, decideOffer } from "../../src/lib/requests/offers";
import { pickupId, tariffFixture } from "../fixtures/delivery-tariff";

const fees = {near:501,standard:1300,difficult:2500};
const policy = (revision:number) => ({
  revision,thresholdMinor:30000,pickupPoints:tariffFixture().pickupPoints,
  zonal:{catalogVersion:"fixture-"+revision,fees},
});
const a = {id:"okami-kaspi",kind:"სოფელი",area:"კასპი",name:"ოკამი",region:"შიდა ქართლი",codes:["0011","1178"],zone:"near"};
const b = {...a,id:"okami-akhalkalaki",area:"ახალქალაქი",region:"სამცხე-ჯავახეთი",codes:["0011"],zone:"difficult"};
const load = (query:string) => GET(new Request("https://example.test/api/delivery/destinations?"+query));

test("a code never sets a fee, uniform and free previews work without an address",()=>{
  const tariff:DeliveryTariff = policy(2);
  assert.equal(deliveryCharge(tariff,29999),null);
  assert.equal(deliveryCharge(tariff,29999,"delivery","near"),501);
  assert.equal(deliveryCharge(tariff,29999,"delivery","standard"),1300);
  assert.equal(deliveryCharge(tariff,29999,"delivery","difficult"),2500);
  assert.equal(deliveryCharge(tariff,30000),0);
  assert.equal(deliveryCharge(tariff,250,"pickup"),0);
  assert.equal(deliveryCharge({...tariff,zonal:{catalogVersion:"v2",fees:{near:1500,standard:1500,difficult:1500}}},250),1500);
});

test("both stores validate the exact destination, freeze terms and never share postal or street data with reservations", async t=>{
  Object.assign(process.env,{DATABASE_URL:"pglite:memory",CATALOG_SOURCE:"file",SESSION_SECRET:"test-delivery-zones",
    PAYMENTS_MODE:"off",EMAIL_TRANSPORT:"off",SMS_PROVIDER:"off"});
  const db = await getDb();
  let revision = 2, directoryReads = 0, bad = "", changes = 0;
  const holds:Array<Record<string,unknown>> = [];
  const sessions:number[] = [];
  const installments:unknown[] = [];
  let staleAtReserve = false;
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    if (url.startsWith("https://pay.flitt.com/api/checkout/")) {
      sessions.push(JSON.parse(String(init.body)).request.amount);
      return Response.json({response:{response_status:"success",checkout_url:"https://pay.flitt.com/checkout",token:"a".repeat(40)}});
    }
    if (url==="https://test-api.tbcbank.ge/oauth/token") return Response.json({access_token:"fixture"});
    if (url.endsWith("/applications")) {
      const id=randomUUID();
      const {priceTotal,products}=JSON.parse(String(init.body));
      installments.push([priceTotal,products.at(-1)]);
      return Response.json({sessionId:id},{status:201,headers:{location:"https://tbcganvadeba.ge/test/"+id}});
    }
    const base = "https://api.khidi.app/api/v1/storefront/"+getStore().id+"-test/showcase";
    assert.ok(url.startsWith(base));
    if (url===base+"?payments=routing") return Response.json({
      revision:1,card:"tbc",applePay:"off",googlePay:"tbc",bogInstallment:false,tbcInstallment:true,
    });
    if (url===base+"?delivery=tariff") return Response.json(bad==="mix" ? {...policy(revision),feeMinor:1} : policy(revision));
    if (url===base+"?delivery=destinations&revision="+revision) {
      directoryReads++;
      const destinations = bad==="duplicate" ? [a,{...a,id:"different"}] : [a,b];
      return Response.json({revision:bad==="stale" ? 8 : revision,destinations});
    }
    const body=JSON.parse(String(init.body));
    if (body.action==="status") return Response.json({status:"REQUESTED"});
    if (body.action==="request_change") {
      assert.equal(body.destinationId,b.id);
      changes++;
      return Response.json({id:body.id});
    }
    assert.equal(body.action,"reserve");
    holds.push(body.tariff);
    if (staleAtReserve) return Response.json({error:"PRECONDITION_FAILED"},{status:409});
    if (body.onlinePayment) return Response.json({status:"RESERVED",expiresAt:new Date(Date.now()+900000).toISOString()});
    return Response.json({status:"REQUESTED",fulfillmentRequestId:randomUUID()});
  });
  for (const brand of ["rodo","agrotrade"]) {
    revision=2;
    process.env.STORE_ID=brand;
    process.env.PUBLIC_BASE_URL="https://"+brand+".example";
    await bootstrapCatalog(db);
    const catalog=await readPublication(), product=catalog.products[0];
    product.visible=true;
    product.availability={status:"in_stock",available_to_sell:5};
    product.price={currency:"GEL",base:355,promo:299.99};
    catalog.source={kind:"khidi_api",mode:"showcase",orders:"staff_reservation"};
    const key=brand+"-test", binding=randomUUID();
    await db.insert(schema.khidiConnections).values({storeId:brand,active:{id:binding,storeKey:key,sealedBearer:seal("fixture",brand,binding+":bearer")}});
    await db.update(schema.storeCatalogs).set({published:catalog,pairedStoreKey:key}).where(eq(schema.storeCatalogs.storeId,brand));
    assert.equal((await load("revision=2&revision=2")).status,400);
    assert.equal((await load("revision=10")).status,409);
    if (brand==="rodo") {
      for (bad of ["duplicate","stale","mix"]) assert.equal((await load("revision=2")).status,503);
      bad="";
    }
    const start=directoryReads, count=holds.length;
    const response=await load("revision=2");
    assert.equal(response.headers.get("Cache-Control"),"no-store");
    assert.deepEqual(await response.json(),{revision:2,destinations:[a,b]});
    const input={name:"ტესტი",phone:"+995599000000",termsVersion:getStore().termsVersion,
      items:[{productId:product.id,qty:1}],displayedPrices:{[product.id]:29999},paymentMethod:"cash" as const,
      deliveryMethod:"delivery" as const,displayedTariffRevision:revision,displayedDeliveryFee:2500,
      checkoutId:randomUUID(),destinationId:b.id,region:b.region,city:b.name,postalCode:"0011",address:"ტესტის ქუჩა 1"};
    for (const invalid of [{destinationId:undefined},{destinationId:a.id},{destinationId:"0011"},{region:a.region},
      {city:"ქუთაისი"},{postalCode:"1178"},{postalCode:"011"},{displayedDeliveryFee:501},{displayedTariffRevision:1}])
      await assert.rejects(createOrder({...input,...invalid}),/cart_changed/);
    assert.equal(holds.length,count);
    const {order} = await createOrder(input);
    assert.equal(order.total,32499);
    assert.deepEqual(holds.at(-1),{revision:2,feeMinor:2500,destinationId:b.id});
    assert.equal(order.city,"ახალქალაქი, სოფელი ოკამი, 0011");
    assert.equal(order.deliveryTariff?.destination?.zone,"difficult");
    assert.equal(order.deliveryTariff?.zonal?.catalogVersion,"fixture-2");
    assert.ok(!JSON.stringify(order.deliveryTariff).includes(a.id));
    assert.ok((await getOrderDocument(order.id))?.includes(order.city!));
    assert.equal((await createOrder(input)).order.id,order.id);
    await assert.rejects(createOrder({...input,postalCode:undefined}),/changed/);
    assert.equal(holds.length,count+1);
    const correction = new FormData();
    for (const [k,v] of Object.entries({id:randomUUID(),number:order.number!,kind:"address",note:"შესწორება",
      region:b.region,city:a.name,address:"ქუჩა 2"})) correction.set(k,v);
    const previous=changes;
    await submitDeliveryChange("customer",order.accessToken,"",correction);
    assert.equal(changes,previous);
    correction.set("city",order.city!);
    await submitDeliveryChange("customer",order.accessToken,"",correction);
    assert.equal(changes,previous+1);
    const pickup = await createOrder({...input,checkoutId:randomUUID(),deliveryMethod:"pickup",pickupId,displayedDeliveryFee:0,
      destinationId:undefined,postalCode:undefined});
    assert.equal(pickup.order.total,29999);
    assert.deepEqual(holds.at(-1),{revision:2,feeMinor:0,pickupId});
    if (brand==="rodo") {
      Object.assign(process.env,{PAYMENTS_MODE:"bank-sandbox",FLITT_GOOGLE_PAY_RODO:"1",
        TBC_INSTALLMENT_API_KEY_RODO:"fixture",TBC_INSTALLMENT_API_SECRET_RODO:"fixture"});
      const card={...input,paymentMethod:"card" as const,checkoutId:randomUUID(),destinationId:a.id,region:a.region,
        postalCode:undefined,displayedDeliveryFee:501};
      const first=await createOrder(card);
      assert.equal(first.order.total,30500);
      assert.equal((await createOrder(card)).order.id,first.order.id);
      assert.deepEqual(sessions,[30500]);
      const wallet={...card,checkoutId:randomUUID(),walletBank:"tbc",walletKind:"googlePay" as const,sheetTotal:30500};
      const interaction={wallet:{kind:"googlePay" as const},ready:()=>{}};
      await assert.rejects(createOrder({...wallet,sheetTotal:29999},{interaction}),/cart_changed/);
      await createOrder(wallet,{interaction});
      assert.deepEqual(sessions,[30500,30500]);
      await createOrder({...card,checkoutId:randomUUID(),paymentMethod:"installment",bankProvider:"tbc-installment-sandbox"});
      assert.deepEqual(installments,[[305,{name:"მიწოდება",price:5.01,quantity:1}]]);
      staleAtReserve=true;
      await createOrder({...card,checkoutId:randomUUID()});
      assert.deepEqual(sessions,[30500,30500]);
      assert.equal(holds.length,count+6);
      for(const hold of holds.slice(-4)) assert.deepEqual(hold,{revision:2,feeMinor:501,destinationId:a.id});
      staleAtReserve=false;
      process.env.PAYMENTS_MODE="off";
    }
    product.price.promo=300;
    await db.update(schema.storeCatalogs).set({published:catalog}).where(eq(schema.storeCatalogs.storeId,brand));
    const free={...input,checkoutId:randomUUID(),displayedPrices:{[product.id]:30000},displayedDeliveryFee:0};
    await assert.rejects(createOrder({...free,destinationId:undefined}),/cart_changed/);
    assert.equal((await createOrder(free)).order.deliveryFee,0);
    assert.deepEqual(holds.at(-1),{revision:2,feeMinor:0,destinationId:b.id});
    assert.equal(directoryReads,start+1);
    revision++;
    await assert.rejects(createOrder({...free,checkoutId:randomUUID()}),/cart_changed/);
    assert.equal((await getOrderForCustomer(order.number!,order.accessToken,false))?.order.deliveryTariff?.revision,2);
  }

  process.env.STORE_ID="standard";
  await bootstrapCatalog(db);
  const catalog=await readPublication(), product=catalog.products[0];
  product.visible=true;
  product.availability.status="confirm_with_store";
  product.price={currency:"GEL",base:null,promo:null};
  await db.update(schema.storeCatalogs).set({published:catalog}).where(eq(schema.storeCatalogs.storeId,"standard"));
  const binding=randomUUID();
  await db.insert(schema.khidiConnections).values({storeId:"standard",active:{id:binding,storeKey:"standard-test",
    sealedBearer:seal("fixture","standard",binding+":bearer")}});
  const request=await createPurchaseRequest({token:newRequestToken(),name:"ტესტი",phone:"599000000",
    deliveryMethod:"delivery",locality:b.name,question:"ფასი?",items:[{productId:product.id,qty:1}]});
  const offer={prices:{[product.id]:10000},deliveryMethod:"delivery",region:b.region,city:b.name,address:"ქუჩა 1",
    fulfilment:"ხვალ",deliveryFee:2500,destinationId:b.id,displayedTariffRevision:revision,
    expiresHours:24,stockEvidence:"საწყობის დადასტურება",confirmed:true};
  assert.equal(await issueOffer(request.id,0,{...offer,deliveryFee:501}),"invalid");
  assert.equal(await issueOffer(request.id,0,offer),"saved");
  revision++;
  const result=await decideOffer({id:request.id,token:request.token,version:1,decision:"accept",consent:true,
    termsVersion:getStore().termsVersion,clarification:""});
  assert.equal(result.result,"accepted");
  const [saved]=await db.select().from(schema.orders).where(eq(schema.orders.storeId,"standard"));
  assert.equal(saved.deliveryTariff?.revision,revision-1);
  assert.equal(saved.total,12500);
  const [outbound]=await unsyncedOrders();
  assert.deepEqual(outbound.deliveryTariff,{revision:revision-1,destinationId:b.id,pickupId:undefined});
  for (const privateField of ["address","city","region","customerPhone","customerEmail","customerName","comment","accessToken","shortCode"])
    assert.ok(!(privateField in outbound));
});
