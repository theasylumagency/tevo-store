import assert from "node:assert/strict";
import test from "node:test";
import { sql } from "drizzle-orm";
import { getDb } from "../../src/db";
import { readSmsPreferences, saveSmsPreferences } from "../../src/lib/messaging/preferences";
import { defaultSmsText } from "../../src/lib/messaging/policy";

test("SMS is store-scoped and off until activation; settings edits preserve the cutoff, reactivation resets it", async () => {
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file" });
  const db = await getDb();
  const initial = await readSmsPreferences("rodo");
  assert.equal(initial.enabled, false);
  assert.equal(initial.activeSince, undefined);
  const first = await saveSmsPreferences({ enabled: true, disabled: ["cash"] }, initial.revision);
  assert.ok(first);
  assert.equal(await saveSmsPreferences({ enabled: false }, initial.revision), null);
  const active = await db.transaction(tx => readSmsPreferences("rodo", tx));
  assert.ok(active.enabled && active.activeSince);
  assert.deepEqual(active.disabled, ["cash"]);
  assert.equal((await readSmsPreferences("agrotrade")).enabled, false);
  const paid = "მადლობა. " + defaultSmsText("paid", "rodo");
  for (const invalid of [paid + " {unknown}", paid + " {link}", paid.replace("{amount}", ""), paid + " https://other.example"]) {
    await assert.rejects(saveSmsPreferences({ templates: { paid: invalid } }, first));
  }
  const edited = await saveSmsPreferences({ enabled: true, disabled: ["issue"], templates: { paid } }, first);
  assert.ok(edited);
  const changed = await readSmsPreferences("rodo");
  assert.deepEqual(changed.activeSince, active.activeSince);
  assert.equal(changed.templates?.paid, paid);
  assert.equal((await readSmsPreferences("agrotrade")).templates, undefined);
  const off = await saveSmsPreferences({ enabled: false }, edited);
  assert.ok(off);
  assert.equal((await readSmsPreferences("rodo")).activeSince, undefined);
  assert.equal(await saveSmsPreferences({ enabled: true }, edited), null);
  assert.equal((await readSmsPreferences("rodo")).enabled, false);
  assert.ok(await saveSmsPreferences({ enabled: true }, off));
  const again = await readSmsPreferences("rodo");
  assert.ok(again.activeSince && again.activeSince > active.activeSince);
  await db.execute(sql`update sms_preferences set enabled_since = null where store_id = 'rodo'`);
  assert.equal((await readSmsPreferences("rodo")).enabled, false);
});
