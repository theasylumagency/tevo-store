import assert from "node:assert/strict";
import test from "node:test";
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
