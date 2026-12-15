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
const ask = (q: string, items = pair, priority = "") => readComparison(q, items, buildComparisonRows(items), priority);

function publishedPair() {
  const items = [product("170F", "85", 1723.5), product("177C-M", "114", 2400)];
  items.forEach((p, i) => {
    p.availability = "in_stock";
    p.specs = [
      { key: "weight_kg", label: "წონა", value: i ? "114 კგ" : "85 კგ" },
      { key: "power_hp", label: "სიმძლავრე", value: (i ? "9" : "7") + " ცხ.ძ., 3600 ბრ/წთ" },
      { key: "working_width_cm", label: "დამუშავების სიგანე", value: "120 სმ" },
    ];
  });
  return items;
}

test("published inline units and matching engine speeds support opposite choices", () => {
  const items = publishedPair();
  const question = "ღირს მეტის გადახდა?";
  const neutral = ask(question, items)!;
  assert.equal(neutral.recommendedId, undefined);
  assert.deepEqual(neutral.priorities?.map(o => o.key), ["weight_kg", "power_hp"]);
  assert.match(ask(question, items, "weight_kg")!.note, /29 კგ.*676,50 ₾-ით ნაკლები/);
  assert.match(ask(question, items, "power_hp")!.note, /2 ცხ.ძ.*676,50 ₾-ით მეტი/);
  assert.equal(ask("ამ ორიდან ხშირად გადასატანად რომელს აირჩევდი და რატომ?", items)?.recommendedId, "170F");
  assert.equal(ask("მეტი სიმძლავრე მჭირდება, რომელს მირჩევ?", items)?.recommendedId, "177C-M");
  assert.equal(ask("მეტი სიმძლავრე არ მჭირდება, რომელს მირჩევ?", items)?.recommendedId, undefined);
  const unavailable = items.map(p => ({ ...p, availability: "out_of_stock" as const }));
  assert.match(ask(question, unavailable)!.note, /მარაგში/);
  assert.equal(ask(question, unavailable, "weight_kg")?.recommendedId, undefined);
});

test("mixed representations agree only on unambiguous values, units and engine speeds", () => {
  const items = publishedPair();
  const choose = (key: string) => ask("ფასი", items, key)?.recommendedId;
  items[0].specs[0] = { ...items[0].specs[0], value: "85", unit: "კგ" };
  assert.equal(choose("weight_kg"), "170F");
  for (const value of ["85", "85–90 კგ", "85 კგ + 5 კგ", "85 lb", "85 კგ-მდე"]) {
    items[0].specs[0] = { key: "weight_kg", label: "წონა", value };
    assert.equal(choose("weight_kg"), undefined);
  }
  for (const value of ["7 ცხ.ძ., 3000 ბრ/წთ", "7/9 ცხ.ძ., 3600 ბრ/წთ", "7 ცხ.ძ.", "7 კვტ, 3600 ბრ/წთ"]) {
    items[0].specs[1].value = value;
    assert.equal(choose("power_hp"), undefined);
  }
});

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

test("the same pair can justify either price, in either order, only after the shopper chooses a priority", () => {
  const a = product("A", "128", 1500);
  const b = product("B", "120", 1699);
  a.specs[1].value = "140";
  for (const items of [[a, b], [b, a]]) {
    const neutral = ask("ღირს მეტის გადახდა?", items)!;
    assert.equal(neutral.recommendedId, undefined);
    assert.deepEqual(neutral.priorities?.map(p => p.key), ["weight_kg", "working_width_cm"]);
    assert.match(neutral.note, /8 კგ.*20 სმ/);
    const portable = ask("ღირს მეტის გადახდა?", items, "weight_kg")!;
    assert.equal(portable.recommendedId, b.id);
    assert.match(portable.note, /8 კგ-ით მსუბუქია.*199 ₾-ით მეტი/);
    assert.equal(portable.facts[1].key, "spec:weight_kg");
    const wider = ask("რომელს მირჩევ?", items, "working_width_cm")!;
    assert.equal(wider.recommendedId, a.id);
    assert.match(wider.note, /20 სმ-ით მეტი.*199 ₾-ით ნაკლები/);
    assert.equal(wider.facts[1].key, "spec:working_width_cm");
  }
});

test("changing or equalising the price updates cost without changing the best match", () => {
  const p = product("A", "120", 150);
  const items = [pair[0], p];
  for (const [promo, text] of [[null, /40 ₾-ით მეტი/], [100.95, /9,05 ₾-ით ნაკლები/], [110, /ფასი იგივეა/]] as const) {
    p.price.promo = promo;
    const result = ask("ფასი", items, "weight_kg")!;
    assert.equal(result.recommendedId, p.id);
    assert.match(result.note, text);
  }
});

test("no price-based fallback for ties, ambiguous measurements, missing prices or unavailable models", () => {
  const a = product("A", "120", 130);
  const b = product("B", "115", 160);
  const advice = () => ask("ფასი", [a,b], "working_width_cm")!;
  for (const spec of [{ value: "120" }, { value: "110–120" }, { num_max: 155 }, { unit: "მ" }, { num: 117 }]) {
    a.specs[1] = { ...pair[0].specs[1], value: "140", ...spec };
    assert.equal(advice().recommendedId, undefined);
    assert.ok(!advice().priorities?.some(o => o.key === "working_width_cm"));
  }
  a.specs[1] = { ...pair[0].specs[1], value: "140" };
  assert.equal(advice().recommendedId, a.id);
  a.availability = "out_of_stock";
  assert.equal(advice().recommendedId, undefined);
  a.availability = "in_stock";
  b.price.base = null;
  assert.equal(advice().recommendedId, undefined);
  assert.equal(ask("ფასი", pair, "power_hp")?.recommendedId, undefined);
});

test("on a larger selection compare to the closest alternative and avoid breaking a tie on price", () => {
  const items = [product("A", "130", 80), product("B", "125", 100), product("C", "120", 115), product("D", "118", 155)];
  const reading = ask("ღირს მეტის გადახდა?", items, "weight_kg")!;
  assert.equal(reading.recommendedId, "D");
  assert.match(reading.note, /AGRI C.*2 კგ-ით.*40 ₾-ით მეტი/);
  items[0].specs[0].value = "118";
  assert.equal(ask("ღირს მეტის გადახდა?", items, "weight_kg")?.recommendedId, undefined);
});

test("power alone is only decisive by request, never proof of suitability for soil or attachments", () => {
  const items = [product("A", "128", 100), product("B", "130", 130)];
  items.forEach((p, i) => p.specs.push({ key: "power_hp", label: "სიმძლავრე", value: String(i + 9), unit: "ცხ.ძ." }));
  assert.equal(ask("ფასი", items, "power_hp")?.recommendedId, "B");
  assert.equal(ask("თიხა მაქვს", items, "power_hp")?.recommendedId, undefined);
  assert.equal(ask("გუთანი მოერგება?", items, "power_hp")?.recommendedId, undefined);
  items[1].specs[2].value = "10 ცხ.ძ., 3600 ბრ/წთ";
  assert.equal(ask("ფასი", items, "power_hp")?.recommendedId, undefined);
});
