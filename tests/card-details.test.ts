import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../data/catalog.json";
import type { Catalog } from "../src/lib/catalog/types";
import { cardDetails, cardIdentity } from "../src/lib/catalog/card-details";

const products = (data as unknown as Catalog).products;
const group = ["170f", "170l", "170b"].map(code => products.find(p => p.slug === "motobloki-agri-" + code)!);

test("like-for-like cards distinguish documented tanks and features without changing PDP facts", () => {
  const details = cardDetails(group);
  assert.deepEqual(group.map(p => details.get(p.id)?.specs.map(s => s.value)), [["7","4"],["7","6"],["7","5"]]);
  assert.ok(group.every(p => details.get(p.id)?.specs[1].key === "fuel_tank_l"));
  assert.match(details.get(group[1].id)!.feature!, /განათებით/);
  assert.match(details.get(group[2].id)!.feature!, /რედუქტორი/);
  assert.deepEqual(cardIdentity(group[0], "AGRI"), { brand: null, model: null });
  assert.equal(cardIdentity({...group[0], model:"170F-2"}, "AGRI").model, "170F-2");
});
test("missing, hidden and unrelated values do not count as differences", () => {
  const [a,b] = group;
  for (const other of [{...b, visible:false}, {...b, product_type:"GENERATOR"},
    {...b, specs:b.specs.filter(s=>["power_hp","working_width_cm"].includes(s.key))}]) {
    assert.equal(cardDetails([a,other]).get(a.id)!.specs[1].key, "working_width_cm");
  }
});
