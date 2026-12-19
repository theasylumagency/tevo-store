import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Catalog } from "../../src/lib/catalog/types";
import { validateImport, CatalogInputError } from "../../src/lib/catalog/publication";
import { buildRoutes, isKnownPath } from "../../src/lib/catalog/routes";

function fixture() {
  const catalog = JSON.parse(readFileSync("data/catalog.json", "utf8")) as Catalog;
  const first = catalog.products.find(p => p.visible)!;
  catalog.products = [first];
  catalog.categories.push({ id: "ROOT", name: "მშობელი", position: 90, product_types: [] },
    { id: "GROUP", name: "ჯგუფი", position: 91, product_types: [first.product_type], parent_id: "ROOT" });
  return catalog;
}
test("A move changes membership without changing type or breaking original links", () => {
  const source = fixture(), product = source.products[0];
  const slug = (s: string) => s.toLowerCase().replaceAll("_", "-");
  const prior = slug(product.category), type = slug(product.product_type);
  product.category = "GROUP";
  const published = validateImport(source);
  const routes = buildRoutes(published);
  assert.deepEqual(published.products[0].price, product.price);
  assert.equal(published.products[0].product_type, product.product_type);
  assert.equal(published.products[0].slug, product.slug);
  for (const id of [prior, "root", "group"]) {
    assert.equal(isKnownPath("/catalog/" + id, routes), true);
    assert.equal(isKnownPath("/catalog/" + id + "/" + type, routes), true);
    assert.equal(isKnownPath("/catalog/" + id + "/unknown", routes), false);
  }
  assert.ok(isKnownPath("/p/" + product.slug, routes));
});
test("Malformed parent, cycle, duplicate, undeclared move and unknown type fail closed", () => {
  for (const change of [
    (f: Catalog) => { f.categories.at(-1)!.parent_id = "BAD"; },
    (f: Catalog) => { f.categories.at(-2)!.parent_id = "GROUP"; },
    (f: Catalog) => { f.categories.push(f.categories[0]); },
    (f: Catalog) => { f.products[0].category = "ROOT"; },
    (f: Catalog) => { f.products[0].product_type = "BAD"; },
  ]) {
    const f = fixture();
    change(f);
    assert.throws(() => validateImport(f), CatalogInputError);
  }
});
