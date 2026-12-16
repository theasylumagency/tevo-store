import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { enqueue, dispatch } from "../../src/lib/messaging/outbox";
import { getSmsSender } from "../../src/lib/messaging/sms";
import { orderSmsKind } from "../../src/lib/messaging/policy";
import { saveSmsPreferences } from "../../src/lib/messaging/preferences";
import { saveSchedule } from "../../src/lib/messaging/schedules";
import { addDays, localDay } from "../../src/lib/messaging/schedule-rules";

test("only an accepted order can trigger transactional SMS",()=>{
  const pending={paymentMethod:"card",paymentStatus:"failed",status:"pending_payment",deliveryMethod:"delivery"};
  for(const event of ["order_created","payment_failed","payment_succeeded","status_changed"])
    assert.equal(orderSmsKind(event,pending),null);
  assert.equal(orderSmsKind("status_changed",{...pending,status:"cancelled"}),null);
  const paid={...pending,paymentStatus:"paid",status:"new"};
  for(const status of ["confirmed","completed","ready_for_pickup"])assert.equal(orderSmsKind("status_changed",{...paid,status}),null);
  assert.equal(orderSmsKind("order_created",{...paid,paymentMethod:"cash",paymentStatus:"unpaid"}),"cash");
  assert.equal(orderSmsKind("status_changed",{...paid,status:"ready_for_pickup",deliveryMethod:"pickup"}),"ready");
});

test("two storefronts, isolated recipients, payment dedupe, delayed dispatch + date, rollback and private errors",async t=>{
  Object.assign(process.env,{STORE_ID:"rodo",DATABASE_URL:"pglite:memory",CATALOG_SOURCE:"file",EMAIL_TRANSPORT:"off",
    SMS_PROVIDER:"smsoffice",SMSOFFICE_API_KEY:"mock",SMS_SENDER:"RODO",PUBLIC_BASE_URL:"https://rodo.ge",NOTIFY_BACKOFF_SCALE_MS:"0"});
  const db=await getDb(), calls:URLSearchParams[]=[];
  let failure=0;
  t.mock.method(globalThis,"fetch",async (url:string,init:RequestInit)=>{
    assert.equal(url,"https://smsoffice.ge/api/v2/send/");
    const form=new URLSearchParams(String(init.body)); calls.push(form);
    assert.equal(init.method,"POST");
    return Response.json({Success:!failure,ErrorCode:failure,Message:"sensitive-provider-text"});
  });
  const details={storeId:"rodo",customerName:"Test",customerPhone:"+995599000000",status:"new",paymentStatus:"paid",
    paymentMethod:"card",subtotal:12345,total:12345,deliveryMethod:"delivery",accessToken:"test-only"};
  const [old]=await db.insert(schema.orders).values({...details,number:"R-100012",shortCode:"OLDb1234",createdAt:new Date(0)}).returning();
  const revision=await saveSmsPreferences({enabled:true},"");
  await enqueue("payment_succeeded",old);
  assert.equal((await db.select().from(schema.notifications)).some(n=>n.orderId===old.id && n.channel==="sms"),false);
  const [order]=await db.insert(schema.orders).values({...details,number:"R-100013",shortCode:"RODO1234"}).returning();
  await Promise.all([enqueue("payment_succeeded",order),enqueue("payment_succeeded",order)]);
  await Promise.all([dispatch(),dispatch()]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].get("urgent"),"true");
  assert.match(calls[0].get("content")!,/RODO.*123,45 ₾.*rodo.ge\/o\/RODO1234/);
  await saveSchedule({action:"confirm",kind:"date",item:0,revision:0,day:addDays(localDay(),1),number:order.number!,actor:"test"});
  await db.update(schema.notifications).set({nextAttemptAt:new Date(0)}).where(eq(schema.notifications.event,"sms_date"));
  const [shipped]=await db.update(schema.orders).set({status:"shipped"}).where(eq(schema.orders.id,order.id)).returning();
  await enqueue("status_changed",shipped);
  await dispatch();
  await dispatch();
  assert.equal(calls.length,2);
  assert.match(calls[1].get("content")!,/გზაშია.*მიწოდების დღეა/);
  const [other]=await db.insert(schema.orders).values({...details,number:"R-100014",shortCode:"WAIT1234"}).returning();
  await enqueue("payment_succeeded",other);
  await saveSmsPreferences({enabled:false},revision!);
  await dispatch();
  assert.equal(calls.length,2);
  Object.assign(process.env,{STORE_ID:"agrotrade",SMS_SENDER:"AgroTrade",PUBLIC_BASE_URL:"https://new.agro-trade.ge"});
  await saveSmsPreferences({enabled:true},"");
  const [loan]=await db.insert(schema.orders).values({...details,storeId:"agrotrade",number:"AT-100015",paymentMethod:"installment",shortCode:"AGRO1234"}).returning();
  await enqueue("payment_succeeded",loan);
  failure=80;
  await dispatch();
  assert.equal(calls.length,3);
  assert.equal(calls[2].get("sender"),"AgroTrade");
  assert.match(calls[2].get("content")!,/განვადება დადასტურდა.*new.agro-trade.ge\/o\/AGRO1234/);
  const [row]=await db.select().from(schema.notifications).where(eq(schema.notifications.orderId,loan.id));
  assert.equal(row.status,"failed");assert.doesNotMatch(row.lastError!,/sensitive-provider-text/);
  await dispatch();
  assert.equal(calls.length,3);
  failure=-100;
  assert.equal((await getSmsSender()!.send(loan.customerPhone,"test")).retryable,true);
  process.env.SMS_ALLOWED_NUMBERS="995555555555";
  assert.equal((await getSmsSender()!.send(loan.customerPhone,"test")).ok,false);
  assert.equal(calls.length,4);
});
