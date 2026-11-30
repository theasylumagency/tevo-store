import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createSearchIndex, searchCatalog } from "../src/lib/catalog/search";
import { canAskModel } from "../src/lib/catalog/search-intent";
import { scrubPhrase } from "../src/lib/analytics/search-sample";
import type { Catalog } from "../src/lib/catalog/types";

const catalog: Catalog = JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8"));
const index = createSearchIndex(catalog);
const machines = index.products.filter(p => p.typeId === "MOTOBLOCK");
const ids = (results: ReturnType<typeof searchCatalog>) => results.products.map(p => p.item.id).sort();
test("pilot examples and held-back paraphrases resolve to published catalog records", () => {
  for (const q of ["სახნავი ტექნიკა მინდა", "აუ არ ვიცი რა მჭირდება ვიცი რომ ეზო მაქვს გადასახბნავი", "მიწის დამუშავება მინდა"]) {
    assert.deepEqual(ids(searchCatalog(index, q)), machines.map(p => p.id).sort(), q);
    assert.equal(searchCatalog(index, q, {exact:true}).intent, undefined);
  }
  for (const [q, shaft] of [["მსხვილღერძიანი გაქვთ?", "მსხვილღერძიანი"], ["წვრილ ღერძიანს ვეძებ", "წვრილღერძიანი"]]) {
    assert.deepEqual(ids(searchCatalog(index,q)), machines.filter(p=>p.shaft===shaft).map(p=>p.id).sort());
  }
  assert.deepEqual(ids(searchCatalog(index,"170F გაქვთ?")), ids(searchCatalog(index,"170F")));
  assert.equal(canAskModel("170F გაქვთ?"), false);
  assert.equal(canAskModel("მოტობლოკი მაქვს"), false);
  const plough = searchCatalog(index,"მოტობლოკი მაქვს, გუთანი მინდა");
  assert.ok(plough.total && plough.products.every(p=>p.item.typeId==="AGRI_ATTACHMENT"));
  const q = "აქედან ყველაზე გამომდგარი რომელია?";
  const scope = machines.slice(2,5).map(p=>p.id);
  assert.deepEqual(ids(searchCatalog(index,q,{scope})), [...scope].sort());
  assert.equal(searchCatalog(index,q).total,0);
  assert.equal(searchCatalog(index,"უაზრო ფრაზა",{meaning:"unrecognised"}).total,0);
});
test("budget and corrected dictation retain useful context while contact details are masked", () => {
  const result = searchCatalog(index, "სახნავი ტექნიკა 2000 ლარამდე");
  assert.ok(result.total && result.products.every(p => p.item.price !== null && p.item.price <= 2000));
  const cleaned = scrubPhrase("მინდა 170F test@example.com +995 555 11 22 33");
  assert.ok(cleaned.includes("170F")); assert.doesNotMatch(cleaned, /@|555/);
});
