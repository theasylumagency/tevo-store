import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { Catalog } from "../src/lib/catalog/types";
import {
  applyCategoryPreferences, categoryConflict, currentPreferences, inheritedCategories,
} from "../src/lib/catalog/category-preferences";

const catalog: Catalog = JSON.parse(readFileSync("data/catalog.json", "utf8"));
const [a, b, c, d, e, f] = catalog.categories.map(item => item.id);

test("local menus inherit new categories, preserve product identity and support an explicit root", () => {
  const source = { ...catalog, categories: catalog.categories.map(item => item.id === a ? { ...item, parent_id: b } : item) };
  assert.equal(applyCategoryPreferences(source, inheritedCategories), source);
  const result = applyCategoryPreferences(source, {
    edits: [{ id: a, parent_id: null, name: "საველე ტექნიკა", nav_hidden: true }, { id: c, parent_id: a }],
    order: [b, a],
  });
  assert.equal(result.products, source.products);
  assert.equal(result.product_types, source.product_types);
  assert.equal(result.generated_at, source.generated_at);
  assert.deepEqual(result.categories.slice(0, 3).map(item => item.id), [b, a, c]);
  assert.equal(result.categories[1].parent_id, null);
  assert.equal(result.categories[1].nav_hidden, true);
  assert.equal(result.categories[2].parent_id, a);
  assert.equal(source.categories[0].parent_id, b);
  assert.notEqual(source.categories[0].name, "საველე ტექნიკა");
});

test("an upstream reparent, withdrawal or removed media cannot revive a category or create a local cycle", () => {
  const source = { ...catalog, categories: catalog.categories.filter(item => item.id !== c)
    .map(item => item.id === a ? { ...item, parent_id: b } : item) };
  const document = {
    order: [c, b], edits: [{ id: b, parent_id: a, name: "ტექნიკა" }, { id: c, name: "ძველი" },
      { id: d, parent_id: c, nav_hidden: true, photo: "canonical/withdrawn.webp" }],
  };
  assert.deepEqual(currentPreferences(source, document), { order: [b],
    edits: [{ id: b, name: "ტექნიკა" }, { id: d, nav_hidden: true }] });
  assert.equal(document.edits[0].parent_id, a);
});

test("a reparent checks the depth of the full subtree", () => {
  const edits = [a, b, c, d].map((id, i) => ({ id, parent_id: [b, c, d, e][i] }));
  assert.equal(categoryConflict(catalog.categories, edits), undefined);
  assert.ok(categoryConflict(catalog.categories, edits.concat({ id: e, parent_id: f })));
  assert.ok(categoryConflict(catalog.categories, [{ id: c, parent_id: c }]));
});
