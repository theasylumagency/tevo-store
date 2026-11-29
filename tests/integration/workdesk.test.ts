import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDb, schema } from "../../src/db";
import { readWorkdesk } from "../../src/lib/admin/workdesk";
import { initialHome, localTime } from "../../src/lib/homepage/model";
import { defaultProfile, policyVersion } from "../../src/lib/voice/model";

test("workdesk counts only actionable records for the current store and role", async () => {
  process.env.STORE_ID = "rodo";
  process.env.DATABASE_URL = "pglite:memory";
  const db = await getDb();
  const now = localTime("2026-11-29T12:00");
  const empty = await readWorkdesk("admin", now);
  assert.deepEqual(empty, { commercial: { newRequests: 0, underReview: 0, newOrders: 0, campaignErrors: [] }, drafts: 0, voice: [] });

  const req = { storeId: "rodo", customerName: "fixture", customerPhone: "599000000", deliveryMethod: "pickup",
    lines: [], catalogVersion: "test", history: [] };
  for (const status of ["new", "in_review", "answered", "closed"] as const) {
    await db.insert(schema.purchaseRequests).values({ ...req, status, tokenHash: status });
  }
  await db.insert(schema.purchaseRequests).values({ ...req, storeId: "standard", status: "new", tokenHash: "other" });
  const order = { storeId: "rodo", customerName: "fixture", customerPhone: "599000000", deliveryMethod: "pickup",
    paymentMethod: "cash", paymentStatus: "unpaid", subtotal: 100, total: 100, accessToken: "unused" };
  await db.insert(schema.orders).values([{ ...order, status: "new" }, { ...order, status: "completed" },
    { ...order, status: "new", storeId: "standard" }]);

  const [store] = await db.select().from(schema.storeCatalogs);
  const sku = store.published.products[0].id;
  const draft = { storeId: "rodo", revision: 1, live: {}, draft: { name: "მონახაზი" } };
  await db.insert(schema.catalogEdits).values([{ ...draft, productId: sku }, { ...draft, productId: "removed-product" }]);

  const current = randomUUID(), old = randomUUID(), trial = randomUUID(), group = randomUUID();
  const run = { storeId: "rodo", scope: "audition" as const, policy: policyVersion, profileVersion: 2,
    profile: defaultProfile, model: "fixture", sourceVersion: "1", completedAt: new Date() };
  await db.insert(schema.voiceRuns).values([{ ...run, id: current, approvedAt: new Date() },
    { ...run, id: trial, basisId: current }, { ...run, id: old, policy: "previous" },
    { ...run, id: group, basisId: current, scope: "catalog" }]);
  await db.insert(schema.voiceProfiles).values({ storeId: "rodo", revision: 2, activeRunId: current, profile: defaultProfile });
  const item = { productId: sku, name: "fixture", facts: [], digest: "1", editRevision: 0, original: "", flags: [], proposal: "ტექსტი" };
  for (const runId of [current, old, trial, group]) {
    await db.insert(schema.voiceItems).values([0, 1, 2].map(i => ({ ...item, productId: sku + i, runId, status: "review" as const })));
  }
  await db.insert(schema.voiceItems).values({ ...item, runId: group, productId: sku + "ready", status: "approved" });
  const doc = initialHome();
  await db.insert(schema.storeHomepages).values({ storeId: "rodo", revision: 1, draft: doc, published: doc, schedule: {
    start: "2026-11-29T11:00", end: "2026-11-29T13:00", document: { ...doc, catalogTitle: "" } } });

  const admin = await readWorkdesk("admin", now);
  assert.equal(admin.commercial?.newRequests, 1);
  assert.equal(admin.commercial.underReview, 1);
  assert.equal(admin.commercial.newOrders, 1);
  assert.ok(admin.commercial.campaignErrors.length > 0);
  assert.equal(admin.drafts, 1);
  assert.deepEqual(admin.voice.map(v => [v.id, v.status, v.total]).sort(), [
    [trial, "review", 3], [group, "review", 3], [group, "approved", 1],
  ].sort());
  const editor = await readWorkdesk("editor", now);
  assert.equal(editor.commercial, null);
  assert.deepEqual(editor.voice.map(v => [v.id, v.status, v.total]), [[group, "review", 3]]);
  assert.equal(editor.drafts, 1);
  assert.deepEqual((await readWorkdesk("admin", localTime("2026-11-29T13:00"))).commercial?.campaignErrors, []);
});
