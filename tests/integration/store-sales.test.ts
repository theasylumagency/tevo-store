import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { editorProduct, importCatalog, setGlobalRule } from "../../src/lib/catalog/editorial";
import { readPublication, readSaleSnapshot, lockedPublication } from "../../src/lib/catalog/published";
import { changeSale, saleHistory } from "../../src/lib/catalog/sales";
import { resolveSales, priorLowest } from "../../src/lib/catalog/sale-model";
import { getDb } from "../../src/db";
import type { Catalog } from "../../src/lib/catalog/types";

test("store sale honors its floor, reference history, exact boundaries and source changes", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "rodo-sales-"));
  const file = path.join(dir, "catalog.json");
  const input: Catalog = JSON.parse(await readFile("data/catalog.json", "utf8"));
  const p = input.products.find(p => p.visible)!;
  p.price = { currency: "GEL", base: 100, promo: null };
  Object.assign(process.env, { STORE_ID: "rodo", DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file", CATALOG_PATH: file });
  try {
    await writeFile(file, JSON.stringify(input));
    const version = async () => (await editorProduct(p.id))!.version;
    const product = (catalog: Catalog) => catalog.products.find(item => item.id === p.id)!;
    const stamp = (t: number) => new Date(t + 4 * 3600_000).toISOString().slice(0, 16);
    await setGlobalRule({ kind: "fixed", amount: 3000 }, await version(), "Owner");
    const end = stamp(Date.now() + 3600_000);
    const offer = (amount: string, start = "") => ({ kind: "start" as const, amount, start, end });
    await assert.rejects(changeSale(p.id, await version(), offer("99.99"), "Owner"));
    await assert.rejects(changeSale(p.id, await version(), offer("130"), "Owner"));
    const v = await version();
    const attempts = await Promise.allSettled([1, 2].map(() => changeSale(p.id, v, offer("115"), "Owner")));
    assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
    const snapshot = await readSaleSnapshot(), w = snapshot.windows[p.id];
    assert.deepEqual(product(await readPublication()).price, { currency: "GEL", base: 130, promo: 115, lowest30: 100 });
    const catalog = await (await getDb()).transaction(tx => lockedPublication(tx, "rodo"));
    assert.equal(product(catalog!).price.promo, 115);
    assert.equal(product(resolveSales(snapshot, w.start - 1)).price.promo, null);
    assert.equal(product(resolveSales(snapshot, w.start)).price.promo, 115);
    assert.equal(product(resolveSales(snapshot, w.end - 1)).price.promo, 115);
    assert.equal(product(resolveSales(snapshot, w.end)).price.promo, null);
    await changeSale(p.id, await version(), { kind: "stop", saleId: w.id }, "Owner");
    assert.equal(product(await readPublication()).price.base, 130);
    const start = stamp(Date.now() + 1800_000);
    await changeSale(p.id, await version(), offer("110", start), "Admin");
    assert.equal(product(await readPublication()).price.promo, null);
    p.price.base = 112;
    await writeFile(file, JSON.stringify(input));
    await importCatalog();
    assert.equal((await readSaleSnapshot()).windows[p.id], undefined);
    assert.match((await saleHistory(p.id))[0].closedBy!, /იმპორტი/);
    p.price.base = 100;
    await writeFile(file, JSON.stringify(input));
    await importCatalog();
    assert.equal(product(await readPublication()).price.promo, null);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("30-day reference includes previous local offers only while actually live", () => {
  const day = 86400_000, start = 60 * day;
  assert.equal(priorLowest(start, 13000, [], [
    { start: 5 * day, end: 28 * day, amount: 8000 }, { start: 31 * day, end: 32 * day, amount: 11000 },
    { start: 40 * day, end: 39 * day, amount: 5000 },
  ]), 11000);
});
