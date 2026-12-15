import assert from "node:assert/strict";
import { test } from "node:test";
import { buildComparisonRows } from "../src/lib/choices/comparison";
import type { ChoiceProduct } from "../src/lib/choices/types";
import { comparisonQuestions, readComparison } from "../src/presentations/rodo/valiko/comparison";

function product(id: string, weight: string, base: number | null = 110): ChoiceProduct {
  return {
    id, name: "AGRI " + id, slug: id, model: id, brand: "AGRI", productType: "MOTOBLOCK",
    productTypeLabel: "მოტობლოკები", typeHref: "/catalog", image: null,
    availability: "confirm_with_store", price: { currency: "GEL", base, promo: null },
    specs: [
      { key: "weight_kg", label: "წონა", value: weight, unit: "კგ" },
      { key: "working_width_cm", label: "დამუშავების სიგანე", value: "120", unit: "სმ" },
    ], attributes: [],
  };
}

const pair = [product("X", "128"), product("Y", "120", 115)];
const ask = (q: string, items = pair) => readComparison(q, items, buildComparisonRows(items));

test("no unsolicited reading or comparison of missing or unrelated products", () => {
  assert.equal(ask("  "), null);
  assert.equal(ask("ფასი", []), null);
  assert.equal(ask("ფასი", [pair[0]]), null);
  assert.equal(ask("ფასი", [pair[0], { ...pair[1], productType: "TIRE" }]), null);
  assert.deepEqual(ask("ხვალ როგორი ამინდი იქნება?")?.facts, []);
});

test("current promo price, non-integer difference, unpriced and equal items", () => {
  const p = product("A", "130", 150);
  p.price.promo = 100.95;
  assert.match(ask("ღირს მეტის გადახდა?", [p, ...pair])!.title, /14,05 ₾/);
  assert.equal(ask("ფასები", [p, p])?.title, "ფასი ერთია");
  const missing = [product("B", "120", null), ...pair];
  assert.match(ask("იაფი", missing)!.title, /დასაზუსტებელია/);
  assert.ok(!comparisonQuestions(missing, buildComparisonRows(missing)).includes("ღირს მეტის გადახდა?"));
});

test("names the lighter model only on complete and comparable readings", () => {
  assert.match(ask("რომელი უფრო მსუბუქია?")!.title, /AGRI Y 8 კგ-ით/);
  for (const spec of [{unit:"kg"}, {unit:undefined}, {num_max:135}, {value:"10–15"}, {value:""}, {value:"0"}]) {
    const p = product("Z", "125");
    Object.assign(p.specs[0], spec);
    assert.equal(ask("წონა", [p, ...pair])!.title, "წონა გადასამოწმებელია");
  }
  const duplicate = product("Z", "125");
  duplicate.specs.push(duplicate.specs[0]);
  assert.equal(ask("წონა", [duplicate, ...pair])!.title, "წონა გადასამოწმებელია");
  assert.match(ask("წონა", [...pair, product("A", "120"), product("B", "135")])!.title, /15 კგ/);
});

test("a tool width does not prove clearance or fitment, and live rows replace old readings", () => {
  const rows = buildComparisonRows(pair);
  assert.match(ask("ვენახის რიგებში რომელი გამოდგება?")!.note, /ბორბლებიანად/);
  assert.match(ask("ამას გუთანი მოერგება?")!.note, /ვერ დავადასტურებ/);
  assert.doesNotMatch(ask("მძიმე მიწა მაქვს")!.title, /მსუბუქია/);
  for (const q of comparisonQuestions(pair,rows)) {
    const reading = readComparison(q,pair,rows)!;
    assert.ok(reading.facts.length && reading.facts.every(r => rows.includes(r)));
  }
  assert.equal(ask("რით განსხვავდება?")?.facts[0].key, "spec:weight_kg");
  assert.equal(ask("რით განსხვავდება?", [pair[0],product("B","128")])?.facts.length, 0);
});

test("price advice uses comparable working widths only, in either product order", () => {
  const a = product("A", "115", 1400);
  const b = product("B", "105", 1600);
  a.specs[1].value = "140";
  for (const items of [[a, b], [b, a]]) assert.match(ask("ღირს მეტის გადახდა?",items)!.note, /უფრო იაფს მეტი/);
  b.specs[1].value = "110–120";
  assert.doesNotMatch(ask("ფასი",[a,b])!.note, /უფრო იაფს მეტი/);
});
