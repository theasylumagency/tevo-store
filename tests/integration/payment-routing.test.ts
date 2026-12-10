import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { resolveRouting, selectCheckoutProvider, type Routing } from "../../src/lib/payments/routing";
import { openBog, acceptBogApple } from "../../src/lib/payments/bog-live";
import { getDb, schema } from "../../src/db";
import { createOrder, getOrderForCustomer, startPayment } from "../../src/lib/orders/service";
import { recoverCheckout } from "../../src/lib/orders/checkout-recovery";
import { readPublication } from "../../src/lib/catalog/published";
import { seal } from "../../src/lib/khidi/credentials";
import { pickupId, tariffFixture } from "../fixtures/delivery-tariff";

const routes:Routing = {revision:1,card:"tbc",applePay:"tbc",googlePay:"bog",bogInstallment:true,tbcInstallment:true};
const env = {STORE_ID:"rodo",DATABASE_URL:"pglite:memory",CATALOG_SOURCE:"file",PAYMENTS_MODE:"live",
  SESSION_SECRET:"local-routing-payment-fixture-secret",PUBLIC_BASE_URL:"https://store.example",
  BOG_CLIENT_ID_RODO:"fixture",BOG_CLIENT_SECRET_RODO:"fixture",BOG_LIVE_ENABLED_RODO:"1",BOG_INSTALLMENT_RODO:"1",
  FLITT_MERCHANT_ID_RODO:"8765432",FLITT_SECRET_RODO:"fixture-signing-key", FLITT_APPLE_PAY_RODO:"1",
  BOG_GOOGLE_PAY_RODO:"1",GOOGLE_PAY_MERCHANT_ID_RODO:"fixture-id"};

test("selections intersect merchant capabilities, stay store scoped, and reject an overridden card route", () => {
  Object.assign(process.env,env);
  const chosen = resolveRouting(routes,"rodo");
  assert.equal(chosen.card?.id,"tbc");
  assert.equal(chosen.applePay?.provider.id,"tbc");
  assert.equal(chosen.googlePay?.provider.id,"bog");
  assert.deepEqual(chosen.installments.map(p=>p.id),["bog"]);
  assert.equal(selectCheckoutProvider(chosen,"card","bog"),null);
  assert.equal(selectCheckoutProvider(chosen,"installment","tbc-installment"),null);
  const off = resolveRouting({...routes,card:"off",applePay:"off",googlePay:"off",bogInstallment:false},"rodo");
  assert.ok(!off.card && !off.applePay && !off.googlePay && !off.installments.length);
  assert.ok(!resolveRouting(routes,"standard").card);
});

test("wallet order and reservation settle once on the original bank after routing changes",async t => {
  Object.assign(process.env,env);
  const db = await getDb();
  const catalog = await readPublication(), item = catalog.products[0];
  item.visible = true; item.availability = {status:"in_stock",available_to_sell:5}; item.price = {currency:"GEL",base:115,promo:null};
  catalog.source = {kind:"khidi_api",mode:"showcase",orders:"staff_reservation"};
  await db.update(schema.storeCatalogs).set({published:catalog,pairedStoreKey:"store-test"}).where(eq(schema.storeCatalogs.storeId,"rodo"));
  const binding = randomUUID();
  await db.insert(schema.khidiConnections).values({storeId:"rodo",active:{id:binding,storeKey:"store-test",sealedBearer:seal("fixture-token","rodo",binding+":bearer")}});
  let policy:Routing = routes, attempts=0, holds=0, commits=0, captured=false, offline=false, id="";
  const bankId=randomUUID(), encrypted="opaque-google-token";
  t.mock.method(globalThis,"fetch",async (url:string, init:RequestInit) => {
    if (url.endsWith("?payments=routing")) return Response.json(policy);
    if (url.endsWith("?delivery=tariff")) return Response.json(tariffFixture());
    if (url.includes("oauth2.bog.ge")) return Response.json({access_token:"fixture"});
    if (url.endsWith("/ecommerce/orders")) {
      const body=JSON.parse(String(init.body)); attempts++; id=body.external_order_id;
      assert.deepEqual(body.payment_method,["google_pay"]);
      assert.deepEqual(body.config.google_pay,{external:true,google_pay_token:encrypted});
      assert.equal(body.purchase_units.total_amount,115);
      return Response.json({id:bankId,_links:{redirect:{href:"https://payment.bog.ge/api/3ds/check"}}});
    }
    if (url.includes("/receipt/") && offline) throw new Error("Bank status unavailable");
    if (url.includes("/receipt/")) return Response.json({order_id:bankId,external_order_id:id,order_status:{key:captured?"completed":"processing"},
      purchase_units:{currency_code:"GEL",request_amount:"115.00",transfer_amount:captured?"115.00":"0.00"}});
    const body=JSON.parse(String(init.body));
    if (body.action==="reserve") {holds++; assert.equal(body.onlinePayment,"CARD"); return Response.json({status:"RESERVED",expiresAt:new Date(Date.now()+900000).toISOString()});}
    assert.equal(body.action,"bank_commit"); commits++; return Response.json({status:"REQUESTED",fulfillmentRequestId:randomUUID()});
  });
  const input = {name:"ტესტი",phone:"+995599000000",termsVersion:"v1",checkoutId:randomUUID(),items:[{productId:item.id,qty:1}],
    displayedPrices:{[item.id]:11500},pickupId,deliveryMethod:"pickup" as const,paymentMethod:"card" as const,
    walletKind:"googlePay" as const,walletBank:"bog",sheetTotal:11500};
  const interaction={wallet:{kind:"googlePay" as const,googleToken:encrypted},ready:()=>{}};
  await assert.rejects(createOrder({...input,sheetTotal:100},{interaction}),/cart_changed/);
  const {order,redirectUrl}=await createOrder(input,{interaction});
  offline = true;
  await assert.rejects(getOrderForCustomer(order.number!,order.accessToken,"strict"),/Bank status unavailable/);
  assert.equal((await recoverCheckout(input.checkoutId)).state,"awaiting");
  assert.equal(attempts,1);
  offline = false;
  assert.equal((await recoverCheckout(input.checkoutId)).state,"awaiting");
  assert.equal(order.bankProvider,"bog"); assert.equal(redirectUrl,"https://payment.bog.ge/api/3ds/check");
  assert.equal((await createOrder(input,{interaction})).order.id,order.id);
  policy={...routes,googlePay:"off",card:"tbc"};
  assert.equal(await startPayment(order,"card"),redirectUrl);
  assert.equal((await getOrderForCustomer(order.number!,order.accessToken))!.order.paymentStatus,"pending");
  captured=true;
  await getOrderForCustomer(order.number!,order.accessToken);
  const paid=(await getOrderForCustomer(order.number!,order.accessToken))!;
  assert.deepEqual(await recoverCheckout(input.checkoutId),{state:"settled",url:"/order/"+order.number+"?t="+order.accessToken,items:input.items});
  assert.equal(paid.order.paymentStatus,"paid"); assert.equal(holds,1); assert.equal(attempts,1); assert.equal(commits,1);
  assert.ok(!JSON.stringify(paid.payments[0]).includes(encrypted));
});

test("Apple session, encrypted authorisation and selected installment terms use distinct bank requests",async t => {
  Object.assign(process.env,env);
  const bankId=randomUUID(), payId=randomUUID();
  const base={paymentId:payId,orderNumber:"T-1",amount:700,currency:"GEL" as const,method:"card" as const,storeId:"rodo",
    returnUrl:"https://store.example/order/T-1?t=xyz",callbackUrl:"https://store.example/callback",
    items:[{name:"Part",productId:"sku",qty:1,unitPrice:700}]};
  let method="apple_pay";
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit) => {
    if (url.includes("oauth2.")) return Response.json({access_token:"fixture"});
    const body=JSON.parse(String(init.body));
    if (url.endsWith("/payment")) {
      assert.equal(body.apple_pay_token,"opaque-apple-wallet"); return Response.json({id:bankId,status:"completed"});
    }
    assert.deepEqual(body.payment_method,[method]);
    if (method==="apple_pay") {
      assert.equal(body.config.apple_pay.external,true); return Response.json({id:bankId,result:{merchantSessionIdentifier:"session"}});
    }
    assert.deepEqual(body.config.loan,{month:6,type:"fixture"});
    return Response.json({id:bankId,_links:{redirect:{href:"https://payment.bog.ge/loan"}}});
  });
  const apple=await openBog({...base,wallet:{kind:"applePay"}});
  assert.equal(apple.walletSession?.merchantSessionIdentifier,"session");
  assert.equal(await acceptBogApple("rodo",bankId,"opaque-apple-wallet",randomUUID()),true);
  method="bog_loan";
  assert.equal((await openBog({...base,method:"installment",loan:{month:6,type:"fixture"}})).redirectUrl,"https://payment.bog.ge/loan");
});

test("embedded Flitt wallets receive a signed, amount-bound checkout token", async t => {
  const {openFlitt,flittSignature} = await import("../../src/lib/payments/flitt");
  const merchant = {id:8765432,secret:"merchant-test-key"};
  const payId = randomUUID();
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    assert.equal(url,"https://pay.flitt.com/api/checkout/token");
    const {request} = JSON.parse(String(init.body));
    assert.equal(request.order_id,payId);
    assert.equal(request.amount,12345);
    assert.equal(request.currency,"GEL");
    assert.equal(request.merchant_id,merchant.id);
    assert.equal(request.signature,flittSignature(request,merchant.secret));
    assert.ok(!request.response_url.includes("customer-secret"));
    return Response.json({response:{response_status:"success",token:"a".repeat(40)}});
  });
  for (const kind of ["applePay","googlePay"] as const) {
    const created = await openFlitt({paymentId:payId,storeId:"rodo",orderNumber:"R-1",currency:"GEL",amount:12345,
      method:"card",wallet:{kind},items:[{name:"Part",productId:"sku",qty:1,unitPrice:12345}],
      returnUrl:"https://store.example/order/R-1?t=customer-secret",callbackUrl:"https://store.example/api/payments/tbc/callback"},merchant);
    assert.equal(created.providerRef,payId);
    assert.equal(created.checkoutToken,"a".repeat(40));
    assert.equal(created.redirectUrl,"/order/R-1?t=customer-secret");
  }
});
