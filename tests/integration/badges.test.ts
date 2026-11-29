import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { changePick, recentDebuts, upcomingPicks } from "../../src/lib/badges/service";
import { tbilisiDay } from "../../src/lib/badges/model";
import { importCatalog } from "../../src/lib/catalog/editorial";
import type { Catalog } from "../../src/lib/catalog/types";

test("daily selections reject stale edits and reimports never reset the first public appearance", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "store-badges-"));
  const file = path.join(dir, "catalog.json");
  const catalog: Catalog = JSON.parse(await readFile("data/catalog.json", "utf8"));
  const existing = catalog.products.find(p => p.visible && p.price.base && p.availability.status !== "out_of_stock")!;
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file", CATALOG_PATH: file });
  const day = tbilisiDay(Date.now()), selection = { productId: existing.id, reason: "გამოსადეგია სეზონის დასაწყისში" };
  const save = async () => { await writeFile(file, JSON.stringify(catalog)); await importCatalog(); };
  try {
    await writeFile(file, JSON.stringify(catalog));
    assert.deepEqual(await recentDebuts(Date.now()), []);
    const pair = await Promise.allSettled([1,2].map(() => changePick(day, "", selection, "Owner")));
    assert.equal(pair.filter(p => p.status === "fulfilled").length, 1);
    const [first] = await upcomingPicks(day);
    assert.equal(first.actor, "Owner");
    await changePick(day, first.revision, { ...selection, reason: "შესწორება" }, "Other Admin");
    await assert.rejects(changePick(day, first.revision, null, "Owner"));
    const [second] = await upcomingPicks(day);
    await changePick(day, second.revision, null, "Other Admin");
    assert.deepEqual(await upcomingPicks(day), []);
    await assert.rejects(changePick(day, "", { ...selection, productId: "at-999999" }, "Owner"));
    const added = { ...existing, id: "at-999999", slug: "badge-fixture", visible: false };
    catalog.products.push(added);
    await save();
    assert.deepEqual(await recentDebuts(Date.now()), []);
    added.visible = true;
    await save();
    const debuts = await recentDebuts(Date.now());
    assert.equal(debuts[0].productId, added.id);
    catalog.products.pop();
    await save();
    catalog.products.push(added);
    await save();
    assert.deepEqual(await recentDebuts(Date.now()), debuts);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
