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
test("shopping questions resolve repeated and inflected catalog types", () => {
  const reported = "მოტობლოკი, მოტობლოკს ვეძებ და რას მირჩევთ?";
  for (const [query, type] of [
    [reported, "MOTOBLOCK"],
    ["მოტობლოკს ვეძებ", "MOTOBLOCK"],
    ["რას მირჩევთ, კულტივატორს ვეძებ?", "MOTOBLOCK"],
    ["საბურავებს ვეძებ, რომელს მირჩევ?", "TIRE"],
    ["წყლის ტუმბო, წყლის ტუმბოს ვეძებ", "WATER_PUMP"],
  ]) {
    const expected = index.products.filter(item => item.typeId === type).map(item => item.id).sort();
    assert.ok(expected.length > 0);
    const result = searchCatalog(index, query);
    assert.deepEqual(ids(result), expected, query);
    assert.equal(result.query, query);
    assert.equal(result.correction, null);
    assert.equal(result.types[0]?.id, type);
    const preview = searchCatalog(index, query, {limit: 5});
    assert.equal(preview.total, expected.length);
    assert.deepEqual(preview.products, result.products.slice(0, 5));
  }
  assert.equal(searchCatalog(index, reported, {exact: true}).total, 0);
  assert.deepEqual(ids(searchCatalog(index, "170F ვეძებ და რას მირჩევთ?")), ids(searchCatalog(index, "170F")));
  for (const query of ["რას მირჩევთ?", "მოტობლოკს არ ვეძებ, რას მირჩევთ?",
    "მოტობლოკს ვეძებ 99999 ლარამდე, რას მირჩევთ?", "მოტობლოკი ან საბურავი, რას მირჩევთ?"]) {
    assert.equal(searchCatalog(index, query).total, 0, query);
  }
});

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

test("an uncertain spoken brand keeps the named product type and offers a scoped catalog brand", () => {
  const q = "მოტობლოკი მჭირდება, მე მგონი ჰიროკო ქვია.";
  const result = searchCatalog(index, q);
  assert.deepEqual(ids(result), machines.map(p => p.id).sort());
  assert.equal(result.correction, null);
  assert.equal(result.namedType?.brand?.label, "Hiromiki");
  assert.equal(result.namedType?.brand?.href, "/catalog/agri-machinery/motoblock?brand=hiromiki");
  assert.equal(searchCatalog(index, q, {limit: 5}).namedType?.brand?.href, result.namedType?.brand?.href);
  assert.equal(searchCatalog(index, q, {exact:true}).total, 0);
  assert.equal(searchCatalog(index, "მგონი ჰიროკო ჰქვია, მოტობლოკს ვეძებ").namedType?.brand?.label, "Hiromiki");
  assert.equal(searchCatalog(index, "მოტობლოკი მინდა, მგონი აბგდევზ ქვია").namedType?.brand, undefined);
  assert.equal(searchCatalog(index, "მოტობლოკი 171F მგონი ჰიროკო ქვია").namedType, undefined);
  assert.equal(searchCatalog(index, "მოტობლოკი არ მინდა, მგონი ჰიროკო ქვია").namedType, undefined);
  const ambiguous = { ...index, brands:[...index.brands, {id:"hiroki",name:"Hiromiko"}],
    products:[...index.products, {...machines[0], id:"at-000",brandId:"hiroki"}] };
  assert.equal(searchCatalog(ambiguous, q).namedType?.brand, undefined);
});
