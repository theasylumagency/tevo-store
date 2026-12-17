import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { requestProductAlert, manageProductAlert, processProductAlerts } from "../../src/lib/messaging/alerts";
import { readPublication } from "../../src/lib/catalog/published";

test("one-off product alerts require private confirmation, allow revocation and never replay", async t => {
  Object.assign(process.env, {
    DATABASE_URL:"pglite:memory", STORE_ID:"rodo", CATALOG_SOURCE:"file", PUBLIC_BASE_URL:"https://rodo.example",
    SESSION_SECRET:"test-only-session-secret", SMS_PROVIDER:"smsoffice", SMSOFFICE_API_KEY:"test-only",
    SMS_SENDER:"RODO", SMS_ALPHABET:"georgian",
  });
  const db = await getDb();
  const catalog = await readPublication();
  const item = catalog.products[0];
  item.visible = true;
  item.price = {currency:"GEL",base:100,promo:null};
  item.availability = {status:"out_of_stock",available_to_sell:0};
  const publish = () => db.update(schema.storeCatalogs).set({published:catalog}).where(eq(schema.storeCatalogs.storeId,"rodo"));
  await publish();
  const messages:string[] = [];
  t.mock.method(globalThis, "fetch", async (_url:string,init:RequestInit)=>{
    const params = new URLSearchParams(String(init.body));
    messages.push(params.get("content")!);
    return Response.json({Success:true,Output:"sent"});
  });
  const input = {productId:item.id,kind:"stock",phone:"+995500000001",consent:true,ip:"192.0.2.1",threshold:0};
  const day = new Date("2026-12-16T10:00Z"),night = new Date("2026-12-16T21:00Z");
  await requestProductAlert(input);
  assert.equal(messages.length,0);
  await db.execute(sql`insert into sms_preferences (store_id,config,enabled_since) values ('rodo','{"enabled":true}',now())`);
  await requestProductAlert({...input,consent:false});
  assert.equal(messages.length,0);
  await requestProductAlert(input);
  await requestProductAlert(input);
  assert.equal(messages.length,1);
  assert.match(messages[0],/RODO · მარაგი.*15 წუთში ან გააუქმეთ/);
  assert.ok(messages[0].length<=134);
  const first=messages[0].split("#")[1];
  assert.equal((await manageProductAlert(first,"view")).state,"pending");
  process.env.STORE_ID="agrotrade";
  assert.equal((await manageProductAlert(first,"cancel")).state,"expired");
  process.env.STORE_ID="rodo";
  assert.equal((await manageProductAlert(first,"confirm")).state,"active");
  assert.equal((await manageProductAlert(first,"cancel")).state,"cancelled");
  assert.equal((await manageProductAlert(first,"confirm")).state,"cancelled");
  await requestProductAlert({...input,phone:"+995500000002",kind:"price",threshold:10000});
  await requestProductAlert({...input,phone:"+995500000003"});
  await requestProductAlert({...input,phone:"+995500000004"});
  assert.equal(messages.length,4);
  for (const text of messages.slice(1,3)) {
    assert.equal((await manageProductAlert(text.split("#")[1],"confirm")).state,"active");
  }
  item.availability={status:"in_stock",available_to_sell:1};
  await publish();
  await processProductAlerts(night);
  assert.equal(messages.length,4);
  await Promise.all([processProductAlerts(day),processProductAlerts(day)]);
  assert.equal(messages.length,5);
  assert.match(messages[4], /მარაგშია/);
  assert.match(messages[4], /ერთჯერადი SMS$/);
  item.price.promo=90;
  await publish();
  await processProductAlerts(day);
  await processProductAlerts(day);
  assert.equal(messages.length,6);
  assert.match(messages[5], /90 ₾/);
  assert.match(messages[5], /ერთჯერადი SMS$/);
  const { rows } = await db.execute(sql`select phone from sms_product_alerts where status='sent'`);
  assert.deepEqual(rows,[{phone:null},{phone:null}]);
});
