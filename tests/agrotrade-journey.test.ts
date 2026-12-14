import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Catalog } from "../src/lib/catalog/types";
import { createSearchIndex, searchCatalog } from "../src/lib/catalog/search";
import { applyQuery, parseQuery } from "../src/lib/catalog/filters";
import { describesPlot, farmWork, partsQuery, workGuide } from "../src/lib/catalog/agrotrade-search";
import { getDecisionTask } from "../src/lib/decisions/tasks";
import { productQuestion } from "../src/presentations/agrotrade/product-questions";
import { plotFromSearch } from "../src/presentations/agrotrade/search-plot";
import { readSelection } from "../src/presentations/agrotrade/plot-state";

const catalog = JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url), "utf8")) as Catalog;
const index = createSearchIndex(catalog);
const search = (q: string) => searchCatalog(index, q, { agrotrade: true });

test("AgroTrade suggestions, work selector and server agree on the job and visible products", () => {
  for (const [q, intent] of [
    ["მიწა უნდა მოვხნა", "soil"], ["მიწა მაქვს დასამუშავებელი", "soil"], ["ვენახი მაქვს გასაფრეზი", "soil"], ["მიწის მოხვნა მინდა", "soil"],
    ["ეზო მაქვს გასათიბი", "grass"], ["balaxi minda gavTibo", "grass"],
    ["ბაღის მორწყვა", "water"], ["წყალი მინდა ამოვქაჩო ჭიდან", "water"],
    ["ვაზი მინდა შევწამლო", "spray"], ["დენი ხშირად მიდის", "power"],
  ]) {
    const result = search(q);
    assert.equal(result.intent, intent, q);
    const task = getDecisionTask(intent, true)!;
    assert.ok(result.total && result.products.every(p => task.types.includes(p.item.typeId)), q);
    const server = applyQuery(catalog.products, { ...parseQuery({ q }, catalog), agrotrade: true }, catalog);
    assert.ok(server.every(p => p.visible));
    assert.deepEqual(server.map(p => p.id), result.products.map(p => p.item.id), q);
    assert.deepEqual(searchCatalog(index, q, { agrotrade: true, limit: 5 }).products, result.products.slice(0,5));
    assert.ok(workGuide(intent)?.href.startsWith("/choose/"));
  }
  assert.deepEqual(new Set(search("ეზო მაქვს გასათიბი").products.map(p => p.item.typeId)), new Set(["BRUSHCUTTER","LAWN_MOWER"]));
  assert.ok(search("გაზონი მაქვს გასათიბი").products.every(p => p.item.typeId === "LAWN_MOWER"));
  assert.deepEqual(getDecisionTask("grass")?.types, ["BRUSHCUTTER"]);
  assert.equal(searchCatalog(index, "მიწა უნდა მოვხნა").intent, undefined);
  assert.equal(searchCatalog(index, "მიწა უნდა მოვხნა", { agrotrade: true, exact: true }).intent, undefined);
  assert.equal(farmWork("თიბვა არ მინდა"), undefined);
  assert.equal(farmWork("მინდა მოვხნა და გავთიბო"), undefined);
});

test("AgroTrade keeps model codes, parts and tyre dimensions separate from job matching", () => {
  assert.deepEqual(search("170F"), searchCatalog(index, "170F"));
  assert.equal(search("მოტობლოკი 999F მიწის დამუშავება").total, 0);
  assert.equal(search("170F საბურავი").total, 0);
  assert.deepEqual(partsQuery("170F საბურავი"), { model: "170F" });
  assert.equal(partsQuery("4.00-10 საბურავი")?.model, "");
  const tyres = search("4.00-10 საბურავი");
  assert.ok(tyres.total && tyres.products.every(p => p.item.name.includes("4.00-10")));
  assert.equal(search("გუთანი მინდა").intent, "plough");
  const item = { ...index.products[0], name: "ვენახის მორწყვა" };
  assert.equal(searchCatalog({ ...index, products:[item] }, item.name, { agrotrade: true }).products[0].item.id, item.id);
});

test("AgroTrade keeps brand, horsepower and maximum price in job searches", () => {
  const byBrand = search("Hiromiki მიწა უნდა მოვხნა");
  assert.ok(byBrand.total && byBrand.products.every(p => p.item.brandId === "hiromiki"));
  const byPower = search("მიწა მინდა დავამუშაო 7 ცხენის ძალით");
  assert.ok(byPower.total && byPower.products.every(p => p.item.powerHp === 7));
  const withinBudget = search("მოტობლოკი მინდა 1 500 ლარამდე");
  assert.ok(withinBudget.total && withinBudget.products.every(p => p.item.price !== null && p.item.price <= 1500));
  assert.equal(search("მიწა უნდა მოვხნა 90 ლარამდე").total, 0);
});

test("Only structured plot answers and supported product questions are carried over", () => {
  const q = "20 სოტკა მიწა მაქვს გასაფრეზი 1 500 ლარამდე";
  assert.ok(describesPlot(q));
  assert.ok(!describesPlot("20 სოტკა 170F საბურავი"));
  const href = new URL(plotFromSearch(q), "https://example.test");
  assert.equal(href.pathname, "/choose/plot");
  assert.equal(href.search, "");
  const step = readSelection(href.hash);
  assert.equal(step?.area?.sqm, 2000);
  assert.equal(step?.budget, "1500");
  assert.doesNotMatch(decodeURIComponent(href.hash), /სოტკა|მიწა|გასაფრეზი/);
  assert.match(productQuestion("assembly"), /აწყობილს/);
  for (const topic of ["__proto__", "constructor", "unknown", ["assembly"], undefined]) assert.equal(productQuestion(topic), "");
});
