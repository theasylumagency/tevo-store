import assert from "node:assert/strict";
import test from "node:test";
import { eq } from "drizzle-orm";
import { getDb } from "../../src/db";
import { categoryPreferences, storeCatalogs } from "../../src/db/schema";
import { CategoryConflictError, CategoryInputError, publishCategories, readCategoryEditor } from "../../src/lib/catalog/category-editor";
import { inheritedCategories } from "../../src/lib/catalog/category-preferences";
import { readPublication } from "../../src/lib/catalog/published";

Object.assign(process.env, { DATABASE_URL: "pglite:memory", STORE_ID: "rodo", CATALOG_SOURCE: "file", CATALOG_PATH: "data/catalog.json" });

test("only valid local preferences publish, with store isolation, revision conflicts and a reversible reset", async () => {
  const db = await getDb(), initial = await readPublication();
  const [a, b] = initial.categories.map(c => c.id);
  const photo = initial.products.find(p => p.visible && p.media.length)!.media[0].file;
  const available = [photo];
  const { revision, version } = await readCategoryEditor(available);
  const change = { revision, version, document: { order: [b, a], edits: [
    { id: a, name: "საველე ტექნიკა", photo, parent_id: b }, { id: b, nav_hidden: true },
  ] } };
  for (const document of [
    { order: [a, a], edits: [] }, { order: [], edits: [{ id: a, parent_id: "MISSING" }] },
    { order: [], edits: [{ id: a, parent_id: b }, { id: b, parent_id: a }] },
    { order: [], edits: [{ id: a, name: " " }] },
    { order: [], edits: [{ id: a, photo: "https://example.org/not-local.jpg" }] },
    { order: [], edits: [{ id: a, products: ["at-1"] }] },
  ]) {
    await assert.rejects(publishCategories({ revision, version, document }, "admin", available), CategoryInputError);
  }
  await assert.rejects(publishCategories(change, "admin", []), CategoryInputError);
  const attempts = await Promise.allSettled([1, 2].map(() => publishCategories(change, "admin", available)));
  assert.equal(attempts.filter(r => r.status === "fulfilled").length, 1);
  assert.ok(attempts.some(r => r.status === "rejected" && r.reason instanceof CategoryConflictError));
  const live = await readPublication();
  assert.equal(live.categories[0].id, b);
  assert.equal(live.categories[0].nav_hidden, true);
  assert.equal(live.categories[1].name, "საველე ტექნიკა");
  assert.equal(live.categories[1].parent_id, b);
  assert.equal(live.categories[1].photo, photo);
  assert.deepEqual(live.products, initial.products);
  const [original] = await db.select().from(storeCatalogs).where(eq(storeCatalogs.storeId, "rodo"));
  assert.deepEqual(original.published.categories, initial.categories);
  await db.insert(storeCatalogs).values({ ...original, storeId: "standard" });
  process.env.STORE_ID = "standard";
  try {
    assert.deepEqual((await readPublication()).categories, initial.categories);
    assert.equal((await readCategoryEditor(available)).revision, 0);
  } finally { process.env.STORE_ID = "rodo"; }
  const reset = { revision: revision + 1, version, document: inheritedCategories };
  await publishCategories(reset, "admin", available);
  assert.deepEqual((await readPublication()).categories, initial.categories);
  const changed = { ...original.published, categories: original.published.categories.map(c => ({ ...c, name: c.name + "!" })) };
  await db.update(storeCatalogs).set({ published: changed }).where(eq(storeCatalogs.storeId, "rodo"));
  await assert.rejects(publishCategories({ ...change, revision: revision + 2 }, "admin", available), CategoryConflictError);
  assert.equal((await db.select().from(categoryPreferences)).length, 2);
});
