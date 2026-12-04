import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Catalog, Product, Spec } from "../src/lib/catalog/types";
import { buildIronCards, ironFacts, ironTypes, ironValue, selectIronProducts } from "../src/lib/homepage/iron";
import { initialHome, normalizeHome } from "../src/lib/homepage/model";
import { parseHome } from "../src/lib/homepage/validation";
import { summarizeHomeChanges } from "../src/lib/homepage/policy";

const catalog: Catalog = JSON.parse(readFileSync("data/catalog.json", "utf8"));
const auto = { mode: "auto", ids: [] } as const;
const expected = ["motobloki-hiromiki-mq170gs", "martsvleulis-sapkvavi-elektro-mankana-4hp-220v-barbaros",
  "maghali-tsnevis-shemaskhurebeli-aparati-misabmelit", "kvadrotsikli-fixtop-125cc-shavi"];
const source = expected.map(slug => catalog.products.find(p => p.slug === slug)!);

test("iron defaults use the real published catalog and prefer the four supplied examples", () => {
  const cards = buildIronCards({ mode: auto.mode, ids: [] }, catalog);
  assert.deepEqual(cards.map(c => c.type), [...ironTypes]);
  assert.deepEqual(cards.map(c => c.product.slug), expected);
  for (const c of cards) {
    assert.ok(c.facts.length >= 2 && c.facts.length <= 4);
    assert.equal(c.callouts.length, 2, "two distinct visual facts");
    assert.equal(new Set(c.callouts.map(s => s.key)).size, 2);
    assert.ok([...c.facts, ...c.callouts, ...c.notes].every(s => c.product.specs.includes(s)));
    assert.equal(c.product, catalog.products.find(p => p.id === c.product.id));
  }
});

test("catalog changes update facts, prices and stock; missing data is not filled from the mockup", () => {
  const p: Product = { ...source[3], price: { currency: "GEL", base: 1200, promo: 1100, lowest30: 1150 },
    availability: { status: "low_stock", available_to_sell: 1 },
    specs: source[3].specs.filter(s => s.key !== "max_load_kg").map(s =>
      s.key === "max_speed_kmh" ? { ...s, num: 61, value: "61" } : s) };
  const [card] = buildIronCards({ mode: "manual", ids: [p.id] }, { ...catalog, products: [p] });
  assert.equal(card.product.price.promo, 1100);
  assert.equal(card.product.availability.status, "low_stock");
  assert.ok(card.facts.some(s => s.key === "max_speed_kmh" && s.value === "61"));
  assert.ok(![...card.facts, ...card.callouts].some(s => s.key === "max_load_kg"));
  assert.equal(card.callouts.length, 2, "a missing preferred fact is replaced by a real distinct fact");
  assert.ok(card.callouts.some(s => s.key === "max_speed_kmh" && s.value === "61"));
  assert.equal(ironValue({ key: "voltage_v", label: "ძაბვა", value: "220 V – 50~60 Hz", unit: "V" }), "220 V – 50~60 Hz");
  assert.equal(ironValue({ key: "working_width_cm", label: "სიგანე", value: "90–120", unit: "სმ" }), "90–120 სმ");
  const sprayer = source[2];
  assert.ok(ironFacts(sprayer).every(s => sprayer.specs.includes(s)));
  assert.ok(!ironFacts({ ...sprayer, specs: sprayer.specs.filter(s => s.key !== "capacity_l") }).some(s => s.key === "capacity_l"));
});

test("manual selection is independent, ordered and never silently replaced", () => {
  const hidden = { ...source[0], visible: false };
  const sold = { ...source[1], availability: { status: "out_of_stock" as const } };
  const sparse = { ...source[2], specs: [] as Spec[] };
  const valid = source[3];
  const products = [hidden, sold, sparse, valid, ...catalog.products.filter(p => !source.some(s => s.id === p.id))];
  const ids = [valid.id, hidden.id, sold.id, valid.id, sparse.id];
  assert.deepEqual(selectIronProducts({ mode: "manual", ids }, products).map(p => p.id), [valid.id]);
  assert.deepEqual(selectIronProducts({ mode: "hidden", ids }, products), []);
  const fallback = selectIronProducts({ mode: "auto", ids: [] }, products);
  assert.ok(fallback.every(p => p.visible && p.availability.status !== "out_of_stock" && ironFacts(p).length >= 2));
  assert.ok(fallback.length <= 4 && new Set(fallback.map(p => p.product_type)).size === fallback.length);
  assert.ok(!fallback.some(p => p.id === hidden.id || p.id === sold.id || p.id === sparse.id));
});

test("older homepage documents receive the auto default; manual selection persists and is validated", () => {
  const { iron, ...legacy } = initialHome();
  assert.equal(iron.mode, "auto");
  assert.deepEqual(normalizeHome(legacy).iron, { mode: "auto", ids: [] });
  assert.deepEqual(parseHome(legacy).iron, { mode: "auto", ids: [] });
  const manual = { ...initialHome(), iron: { mode: "manual" as const, ids: [source[3].id, source[0].id] } };
  assert.deepEqual(parseHome(manual).iron, manual.iron);
  assert.deepEqual(manual.picks, initialHome().picks);
  assert.ok(summarizeHomeChanges(initialHome(), manual).includes("შეიცვალა რკინა ციფრებში"));
  assert.throws(() => parseHome({ ...manual, iron: { mode: "manual", ids: [source[0].id, source[0].id] } }));
  assert.throws(() => parseHome({ ...manual, iron: { mode: "manual", ids: ["at-1", "at-2", "at-3", "at-4", "at-5"] } }));
  assert.throws(() => parseHome({ ...manual, iron: { mode: "manual", ids: ["https://example.invalid"] } }));
});

test("visual facts prioritize work dimensions, power, speed and load without duplicate power units", () => {
  const cards = buildIronCards({ mode: "auto", ids: [] }, catalog);
  assert.deepEqual(cards[0].callouts.map(s => s.key), ["working_width_cm", "working_depth_cm"]);
  assert.deepEqual(cards[1].callouts.map(s => s.key), ["power_hp", "rpm"]);
  assert.deepEqual(cards[2].callouts.map(s => s.key), ["power_hp", "weight_kg"]);
  assert.deepEqual(cards[3].callouts.map(s => s.key), ["max_load_kg", "max_speed_kmh"]);
  const p: Product = { ...source[1], specs: [...source[1].specs, { key: "power_kw", label: "სიმძლავრე", value: "3", num: 3, unit: "კვტ" }] };
  const [card] = buildIronCards({ mode: "manual", ids: [p.id] }, { ...catalog, products: [p] });
  assert.deepEqual(card.callouts.map(s => s.key), ["power_hp", "rpm"]);
});

test("RODO features AMUR 170GS and replenishes its family only from available paired inventory", () => {
  const amur = catalog.products.find(p => p.id === "at-8605")!;
  const available = (p: Product): Product => ({ ...p, availability: { status: "in_stock", available_to_sell: 10 } });
  const absent = { ...source[0], availability: { status: "out_of_stock" as const, available_to_sell: 0 } };
  const unknown = { ...source[1], availability: { status: "confirm_with_store" as const, available_to_sell: null } };
  const alternate = available(catalog.products.find(p => p.id === "at-9521")!);
  const products = [absent, unknown, alternate, available(amur)];
  const pick = (products: Product[]) => selectIronProducts({ mode: "auto", ids: [] }, products, "rodo").map(p => p.id);
  assert.deepEqual(pick(products), [amur.id]);
  assert.deepEqual(pick(products.slice(0, 3)), [alternate.id]);
  assert.deepEqual(pick(products.slice(0, 2)), []);
  assert.deepEqual(selectIronProducts({ mode: "manual", ids: [absent.id, unknown.id] }, products, "rodo"), []);
});
