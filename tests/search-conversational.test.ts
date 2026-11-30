import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createSearchIndex, searchCatalog } from "../src/lib/catalog/search";
import { parseQuery } from "../src/lib/catalog/filters";
import { listingHref } from "../src/lib/catalog/filter-state";
import { transcriptionKeywords } from "../src/lib/catalog/transcription-context";
import type { Catalog } from "../src/lib/catalog/types";

const catalog: Catalog = JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8"));
const index = createSearchIndex(catalog);

interface Phrase { split: "development" | "holdout"; phrase: string; expected: string; type?: string; brand?: string; offer?: string; missing?: string }
const phrases: Phrase[] = JSON.parse(readFileSync(new URL("./fixtures/search-phrases.json", import.meta.url), "utf8"));

function outcome(phrase: string) {
  const r = searchCatalog(index, phrase);
  const method = r.namedType ? "named-type" : r.recognized ? "recognized" : r.intent ?? (r.correction ? "corrected" : r.total ? "direct" : "empty");
  const applied = r.recognized?.brand && (r.recognized.brand.certain || !r.recognized.type) ? r.recognized.brand.id : undefined;
  return { r, method, type: r.recognized?.type?.id, brand: applied, offer: r.namedType?.brand ? r.recognized?.brand?.id : undefined,
    missing: r.recognized?.missingBrand?.id };
}

// The corpus is the contract: every reported failure becomes a row, and a fix must also hold for the holdout rows.
for (const split of ["development", "holdout"] as const) {
  test(`conversational phrases (${split}) find what the shopper named and ignore the rest`, () => {
    for (const row of phrases.filter(p => p.split === split)) {
      const got = outcome(row.phrase);
      assert.equal(got.method, row.expected, row.phrase);
      if (row.type) assert.equal(got.type, row.type, row.phrase);
      assert.equal(got.brand, row.brand, row.phrase);
      if (row.offer) assert.equal(got.offer, row.offer, row.phrase);
      if (row.missing) assert.equal(got.missing, row.missing, row.phrase);
      if (row.expected !== "empty") assert.ok(got.r.total > 0, row.phrase);
      else assert.equal(got.r.total, 0, row.phrase);
      // Products always match what was recognised: never a brand or type the shopper did not name.
      for (const { item } of got.r.products) {
        if (got.type) assert.equal(item.typeId, got.type, row.phrase);
        if (got.brand) assert.equal(item.brandId, got.brand, row.phrase);
      }
    }
  });
}

test("the reported phrase shows the brand and what it is, keeping unknown words visible", () => {
  const r = searchCatalog(index, "ეგეთი რამაცა მირჩიეს, ჰირომიკო ქვია, მე მგონი. რა არის ნეტავ?");
  assert.equal(r.recognized?.brand?.label, "Hiromiki");
  assert.deepEqual(r.recognized?.brand?.types, ["მოტობლოკები"]);
  assert.ok(r.recognized?.ignored.includes("ეგეთი"));
  assert.ok(r.products.every(({ item }) => item.brandId === "hiromiki"));
  assert.equal(searchCatalog(index, "ეგეთი რამაცა მირჩიეს, ჰირომიკო ქვია", { exact: true }).total, 0);
});

test("a misheard brand is applied alone only when close, and offered next to a type", () => {
  assert.equal(searchCatalog(index, "ეგეთი რამაცა მირჩიეს, ჰირომოკი ქვია").recognized?.brand?.id, "hiromiki");
  const offered = searchCatalog(index, "მოტობლოკი მჭირდება, მე მგონი ჰიროკო ქვია.");
  assert.equal(offered.recognized?.brand?.certain, false);
  assert.ok(offered.products.some(({ item }) => item.brandId !== "hiromiki"));
});

test("a model guess is used only for catalog ids and survives listing links", () => {
  const phrase = "ის რაღაც წითელი რომ იყო გუშინ ტელევიზორში";
  assert.equal(searchCatalog(index, phrase).total, 0);
  const guessed = searchCatalog(index, phrase, { guess: { brand: "buffalo", type: "MOTOBLOCK" } });
  assert.ok(guessed.total > 0);
  assert.ok(guessed.products.every(({ item }) => item.brandId === "buffalo" && item.typeId === "MOTOBLOCK"));
  assert.equal(guessed.recognized?.brand?.certain, false);
  assert.equal(searchCatalog(index, phrase, { guess: { brand: "no-such-brand" } }).total, 0);
  assert.equal(searchCatalog(index, phrase, { guess: { brand: "buffalo" }, exact: true }).total, 0);

  const query = parseQuery({ q: phrase, guess_type: "MOTOBLOCK", guess_brand: "buffalo" }, catalog);
  assert.deepEqual(query.guess, { type: "MOTOBLOCK", brand: "buffalo" });
  assert.match(listingHref("/search", query), /guess_brand=buffalo/);
  assert.doesNotMatch(listingHref("/search", { ...query, exact: true }), /guess_/);
  assert.equal(parseQuery({ q: phrase, guess_brand: "<script>" }, catalog).guess, undefined);
  // A guess is not a filter: it never narrows a search that already found something.
  assert.equal(searchCatalog(index, "Hiromiki", { guess: { brand: "buffalo" } }).products[0]?.item.brandId, "hiromiki");
});

test("transcription keywords come from published products and never carry rejected characters", () => {
  const keywords = transcriptionKeywords(catalog, catalog.products.filter(p => p.visible));
  assert.ok(keywords.includes("Hiromiki") && keywords.includes("ჰირომიკი") && keywords.includes("მოტობლოკი") && keywords.includes("170F"));
  assert.ok(keywords.length <= 80);
  assert.ok(keywords.every(k => !/[<>\r\n]/.test(k)));
  const hidden = catalog.products.map(p => p.brand === "hiromiki" ? { ...p, visible: false } : p).filter(p => p.visible);
  assert.ok(!transcriptionKeywords(catalog, hidden).includes("Hiromiki"));
});
