import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import type { Order } from "../../src/db/schema";
import { defaultSmsText, renderSms, smsKinds, validSmsTemplate, type SmsKind } from "../../src/lib/messaging/policy";
import { readSmsPreferences, saveSmsPreferences } from "../../src/lib/messaging/preferences";
import { enqueueOrderSms, prepareOrderSms } from "../../src/lib/messaging/order-sms";

test("dynamic fields are optional for saved SMS templates, scoped to the event and never repeated", () => {
  for (const storeId of ["rodo","agrotrade","standard"]) {
    for (const kind of smsKinds) assert.ok(validSmsTemplate(kind,defaultSmsText(kind,storeId)));
  }
  const cash = "№{number} მივიღეთ. გადახდა ადგილზე. {link}";
  assert.equal(renderSms("cash","rodo",{templates:{cash}},{number:"R-1",link:"link",due:"unused"}),
    "№R-1 მივიღეთ. გადახდა ადგილზე. link");
  assert.ok(validSmsTemplate("ready","№{number} — {part} მზადაა გასატანად. {link}"));
  assert.ok(validSmsTemplate("paid","№{number} მივიღეთ. {payment} {amount}. {link}"));
  assert.ok(validSmsTemplate("date","№{number} — მიწოდების დღეა {date}. {link}"));
  assert.ok(!validSmsTemplate("cash",cash+" {warehouse}"));
  assert.ok(!validSmsTemplate("cash",cash+" {due} {due}"));
  assert.ok(!validSmsTemplate("cash",cash.replace("{link}","{next}")));
  assert.match(renderSms("date","rodo",{},{number:"R-1",date:"22 დეკემბერი",change:"ახალი",link:"link"}),
    /მიწოდების ახალი დღეა 22 დეკემბერი/);
});

test("pickup, delivery and delayed SMS reflect the actual order and store without leaking other warehouse data",async () => {
  Object.assign(process.env,{STORE_ID:"rodo",DATABASE_URL:"pglite:memory",SMS_PROVIDER:"console",
    CATALOG_SOURCE:"file",SMS_ALPHABET:"georgian",PUBLIC_BASE_URL:"https://rodo.ge"});
  const db=await getDb();
  const point={id:"tb",name:"თბილისის საწყობი",address:"private street",hours:"10-16"};
  const base={storeId:"rodo",customerName:"Test",customerPhone:"+995599000000",status:"new",paymentStatus:"unpaid",
    paymentMethod:"cash",subtotal:15000,total:15000,deliveryFee:0,deliveryMethod:"pickup",pickupPoint:point,accessToken:"secret"};
  const queue=async (order:Order,kind:SmsKind,values?:Record<string,string>)=>{
    const [id]=await enqueueOrderSms(db,order,kind,{dedupe:"full",values});
    const [message]=await db.select().from(schema.notifications).where(eq(schema.notifications.id,id));
    return message;
  };
  const update=async (order:Order,patch:Partial<Order>)=>(await db.update(schema.orders).set(patch)
    .where(eq(schema.orders.id,order.id)).returning())[0];

  const revision=await saveSmsPreferences({enabled:true},"");
  const [pickup,courier,paid]=await db.insert(schema.orders).values([
    {...base,number:"R-123456",shortCode:"Pick1234"},
    {...base,number:"R-123457",shortCode:"Send1234",pickupPoint:null,deliveryMethod:"delivery",deliveryFee:1500,total:16500},
    {...base,number:"R-123458",shortCode:"Paid1234",paymentMethod:"card",paymentStatus:"paid"},
  ]).returning();
  const first=await queue(pickup,"cash");
  assert.equal((await prepareOrderSms(first))?.body,"№R-123456 მივიღეთ. გატანისას 150 ₾. დაელოდეთ SMS-ს. rodo.ge/o/Pick1234");
  assert.ok(first.body.length<=70);
  const delivery=await queue(courier,"cash");
  assert.match(delivery.body,/ჩაბარებისას 165 ₾/);
  assert.doesNotMatch(delivery.body,/გატანისას|მოსვლამდე|დაელოდეთ/);
  assert.ok(delivery.body.length<=70);
  await update(courier,{deliveryFee:null});
  const byPhone=await prepareOrderSms(delivery);
  assert.match(byPhone!.body,/ტელეფონით/);
  assert.doesNotMatch(byPhone!.body,/₾/);

  const payment=await queue(paid,"paid");
  assert.match(payment.body,/გადახდილია 150 ₾.*მოსვლამდე/);
  await update(paid,{status:"confirmed",shipmentSnapshot:{summary:"part_ready",shipments:[]}});
  const delayed=await prepareOrderSms(payment);
  assert.match(delayed!.body,/გადახდილია 150 ₾/);
  assert.doesNotMatch(delayed!.body,/დაელოდეთ/);
  const changed=await saveSmsPreferences({enabled:true,disabled:["ready"]},revision!);
  const disabled=await prepareOrderSms(first);
  assert.match(disabled!.body,/მოსვლამდე დაგვიკავშირდით/);
  assert.doesNotMatch(disabled!.body,/დაელოდეთ/);
  await saveSmsPreferences({enabled:true},changed!);
  const ready=await update(pickup,{status:"ready_for_pickup"});
  assert.equal(await prepareOrderSms(first),null);
  const notice=await queue(ready,"ready");
  assert.match(notice.body,/მზადაა გასატანად\. თბილისის საწყობი\. მოსვლამდე შეგვითანხმეთ დრო\./);
  assert.doesNotMatch(notice.body,/private street|secret|10-16/);
  await update(ready,{status:"cancelled"});
  assert.equal(await prepareOrderSms(notice),null);

  Object.assign(process.env,{STORE_ID:"agrotrade",PUBLIC_BASE_URL:"https://new.agro-trade.ge"});
  const legacy="№{number} — {part} მზადაა გასატანად. {link}";
  const rev=await saveSmsPreferences({enabled:true,templates:{ready:legacy}},"");
  assert.equal((await readSmsPreferences("agrotrade")).templates!.ready,legacy);
  await saveSmsPreferences({enabled:true},rev!);
  const [agro,local]=await db.insert(schema.orders).values([
    {...base,storeId:"agrotrade",number:"AT-123456",shortCode:"Agro1234",pickupPoint:{...point,name:"ზესტაფონის საწყობი"}},
    {...base,storeId:"agrotrade",number:"AT-123457",shortCode:"Agro1235",pickupPoint:null},
  ]).returning();
  const agroFirst=await queue(agro,"cash");
  assert.match(agroFirst.body,/აგროთრეიდი.*გატანისას გადასახდელია 150 ₾.*მოსვლამდე დაელოდეთ SMS-ს/);
  assert.ok(agroFirst.body.length<=134);
  const cancelled=await queue(agro,"cancelled");
  assert.match(cancelled.body,/შეკვეთა გაუქმდა/);
  assert.ok(cancelled.body.length<=70);
  const partial=await queue(agro,"ready",{part:"შეკვეთის ნაწილი"});
  assert.match(partial.body,/შეკვეთის ნაწილი მზადაა გასატანად\. ზესტაფონის საწყობი/);
  assert.ok(partial.body.length<=134);
  const noPoint=await queue(local,"ready");
  assert.match(noPoint.body,/მზადაა გასატანად\. მოსვლამდე/);
  assert.doesNotMatch(noPoint.body,/საწყობი|undefined|\{warehouse\}/);
});
