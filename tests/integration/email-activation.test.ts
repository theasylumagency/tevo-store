import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../../src/db";
import { emailEligible, getEmailSender, smtpFailure } from "../../src/lib/messaging/email";
import { dispatch } from "../../src/lib/messaging/outbox";

test("activation ignores old and stale retries and only dispatches new mail", async () => {
  Object.assign(process.env, { STORE_ID:"rodo", DATABASE_URL:"pglite:memory", CATALOG_SOURCE:"file",
    EMAIL_TRANSPORT:"console", EMAIL_NOT_BEFORE:"bad" });
  assert.equal(emailEligible(new Date()), false);
  process.env.EMAIL_NOT_BEFORE = "2026-01-01T00:00:00Z";
  const db = await getDb();
  const entry = {event:"email_test",channel:"email",audience:"staff",body:"test",recipient:"a@example.test",nextAttemptAt:new Date(0)};
  const old = { ...entry,createdAt:new Date(0) };
  await db.insert(schema.notifications).values([
    {...old,status:"queued",dedupeKey:"queued"},
    {...old,status:"failed",attempts:1,dedupeKey:"failed"},
    {...old,status:"sending",dedupeKey:"stale"},
    {...entry,createdAt:new Date(process.env.EMAIL_NOT_BEFORE),status:"queued",dedupeKey:"new"},
  ]);
  assert.deepEqual(await dispatch(), {sent:1,failed:0});
  const rows = await db.select().from(schema.notifications);
  for (const row of rows) assert.equal(row.status, row.dedupeKey==="new"?"sent":"skipped");
  assert.deepEqual(await dispatch(), {sent:0,failed:0});
});

test("SMTP errors stay private and one notification cannot fan out to multiple recipients", async () => {
  const failure = smtpFailure({code:"EAUTH",responseCode:535,message:"credential",response:"user@example.org"});
  assert.deepEqual(failure,{ok:false,provider:"smtp",error:"EAUTH 535",retryable:false});
  assert.equal(smtpFailure({code:"EDNS",responseCode:451}).retryable,true);
  Object.assign(process.env, { EMAIL_TRANSPORT:"smtp",SMTP_USER:"dummy", SMTP_PASS:"dummy", SMTP_HOST:"localhost" });
  const msg={to:"a@example.test, b@example.test",subject:"test",text:"test"};
  assert.equal((await getEmailSender()!.send(msg)).error,"Invalid mail header");
  assert.equal((await getEmailSender()!.send({...msg,to:"a@example.test",subject:"a\nBcc: hidden"})).retryable,false);
  process.env.EMAIL_TRANSPORT="off";
  assert.equal(getEmailSender(),null);
});

test("cancelled pickup skips a late ready email but keeps the receipt and current cancellation for the buyer", async () => {
  Object.assign(process.env, { STORE_ID:"rodo", DATABASE_URL:"pglite:memory", CATALOG_SOURCE:"file",
    EMAIL_TRANSPORT:"console", EMAIL_NOT_BEFORE:"2026-01-01T00:00:00Z" });
  const db = await getDb();
  const { orders, notifications } = schema;
  const recipient="customer@example.test";
  const [order] = await db.insert(orders).values({
    storeId:"rodo", number:"R-100042", accessToken:randomUUID(), customerName:"Local",
    customerEmail:recipient, customerPhone:"+995599000000", deliveryMethod:"pickup", paymentMethod:"cash",
    paymentStatus:"unpaid", status:"cancelled", subtotal:15000, total:15000, deliveryFee:0,
  }).returning();
  const entry = { orderId:order.id, event:"status_changed", channel:"email", audience:"customer",
    body:"test", recipient, nextAttemptAt:new Date(0), status:"failed", attempts:1 };
  const key = (suffix:string, to=recipient) => [order.id,suffix,"email",to].join(":");
  const oldAddress = "old@example.test";
  await db.insert(notifications).values([
    {...entry,dedupeKey:key("status_ready_for_pickup")},
    {...entry,dedupeKey:key("status_cancelled")},
    {...entry,dedupeKey:key("created"),event:"order_created"},
    {...entry,dedupeKey:key("created",oldAddress),event:"order_created",recipient:oldAddress},
  ]);
  assert.deepEqual(await dispatch(), {sent:2,failed:0});
  const rows = await db.select().from(notifications).where(eq(notifications.orderId,order.id));
  const sent = rows.filter(row=>row.status==="sent").map(row=>row.dedupeKey).sort();
  assert.deepEqual(sent, [key("created"),key("status_cancelled")]);
  assert.equal(rows.filter(row=>row.status==="skipped").length,2);
  const [advanced] = await db.insert(orders).values({
    storeId:"rodo", number:"R-100043", accessToken:randomUUID(), customerName:"Local",
    customerEmail:recipient, customerPhone:"+995599000000", deliveryMethod:"delivery", paymentMethod:"card",
    paymentStatus:"paid", status:"shipped", subtotal:15000, total:16500, deliveryFee:1500,
  }).returning();
  await db.insert(notifications).values({
    ...entry,orderId:advanced.id,dedupeKey:[advanced.id,"status_confirmed","email",recipient].join(":"),
  });
  assert.deepEqual(await dispatch(), {sent:1,failed:0});
  assert.deepEqual(await dispatch(), {sent:0,failed:0});
});
