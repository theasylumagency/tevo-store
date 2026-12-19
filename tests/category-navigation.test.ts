import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { categoryAncestors, categoryNavigation, menuRoots } from "../src/lib/catalog/category-navigation";
import { createSearchIndex, searchCatalog } from "../src/lib/catalog/search";
import { categoryIdsInTree } from "../src/lib/catalog/category-tree";
import { initialHome, newRodoGroup } from "../src/lib/homepage/model";
import { selectRodoGroups } from "../src/lib/homepage/rodo-groups";
import { resolveHomeTarget } from "../src/lib/homepage/selection";
import { assessHome } from "../src/lib/homepage/policy";
import type { Catalog, Category } from "../src/lib/catalog/types";

const source: Catalog = JSON.parse(readFileSync("data/catalog.json", "utf8"));
const root: Category = { id: "TREE_A", name: "ბაღი", position: 1, product_types: [] };
const branch: Category = { id: "TREE_B", name: "ხელსაწყოები", position: 2, parent_id: root.id, product_types: [] };
const leaf: Category = { ...source.categories[0], id: "TREE_C", parent_id: branch.id };
const other: Category = { ...source.categories[1], id: "TREE_D" };
const categories = [other, leaf, root, branch];
const product = { ...source.products[0], category: leaf.id, price: { ...source.products[0].price, base: 50, promo: null },
  visible: true, availability: { status: "in_stock" as const } };
const catalog = { ...source, categories, products: [product] };

test("the menu keeps local order and brings a visible child of a hidden parent to the top", () => {
  assert.deepEqual(menuRoots(categories), [other, root]);
  const hidden = { ...branch, nav_hidden: true };
  assert.deepEqual(menuRoots([other, leaf, root, hidden]), [other, leaf, root]);
  assert.deepEqual(menuRoots([hidden]), []);
});

test("the breadcrumb uses current names, stable URLs and stops safely at a missing, hidden or cyclic parent", () => {
  const map = new Map(categories.map(c => [c.id, c]));
  assert.deepEqual(categoryAncestors(map, leaf), [
    { href: "/catalog/tree-a", label: root.name }, { href: "/catalog/tree-b", label: branch.name }
  ]);
  map.set(branch.id, { ...branch, parent_id: leaf.id });
  assert.deepEqual(categoryAncestors(map, leaf), [{ href: "/catalog/tree-b", label: branch.name }]);
  map.set(branch.id, { ...branch, nav_hidden: true });
  assert.deepEqual(categoryAncestors(map, leaf), []);
  map.delete(branch.id);
  assert.deepEqual(categoryAncestors(map, leaf), []);
});

test("a category with products only in a grandchild supports home links, category shelves and validation", () => {
  const doc = initialHome();
  doc.categoryIds = [root.id];
  doc.rodoGroups = [{ ...newRodoGroup("tree", root.id), source: "category" }];
  const target = { kind: "category" as const, value: root.id, label: root.name };
  assert.equal(resolveHomeTarget(target, catalog), "/catalog/tree-a");
  assert.equal(resolveHomeTarget({ ...target, value: other.id }, catalog), null);
  const group = selectRodoGroups(doc, catalog, [])[0];
  assert.equal(group.href, "/catalog/tree-a");
  assert.deepEqual(group.products, [product]);
  assert.ok(!assessHome(doc, catalog).warnings.some(item => item.code === "missing_categories"));
});

test("split types use scoped visible counts, local covers and opt-in visibility without mutating the input", () => {
  const photo = "homepage/menu.webp";
  const hidden = { ...branch, nav_hidden: true };
  const edited: Catalog = {
    ...catalog, categories: [other, { ...leaf, photo }, root, hidden],
    products: [product, { ...product, id: "other", category: other.id },
      { ...product, id: "parent", category: root.id }, { ...product, id: "draft", visible: false }],
  };
  const menu = categoryNavigation(edited);
  assert.deepEqual(menu.map(c => [c.id, c.count, c.types[0].count]), [
    [other.id, 1, 1], [leaf.id, 1, 1], [root.id, 2, 2],
  ]);
  assert.equal(menu.find(c => c.id === leaf.id)?.photo, undefined);
  const links = categoryNavigation(edited, true, new Set([photo]));
  assert.equal(links.find(c => c.id === leaf.id)?.photo, photo);
  assert.equal(links.find(c => c.id === branch.id)?.count, 1);
  assert.deepEqual([...categoryIdsInTree(edited.categories, root.id)], [root.id, branch.id, leaf.id]);
  assert.deepEqual([...categoryIdsInTree([{ ...root, parent_id: leaf.id }, branch, leaf], root.id)], [root.id, branch.id, leaf.id]);
});

test("an unchanged catalog keeps the original visible categories, order and type counts", () => {
  const visible = source.products.filter(p => p.visible);
  const menu = categoryNavigation(source);
  assert.deepEqual(menu.map(c => c.id), source.categories.filter(c => visible.some(p => p.category === c.id)).map(c => c.id));
  for (const c of menu) {
    const products = visible.filter(p => p.category === c.id);
    assert.equal(c.count, products.length);
    assert.deepEqual(c.types.map(type => [type.id, type.count]), c.product_types.filter(id => products.some(p => p.product_type === id))
      .map(id => [id, products.filter(p => p.product_type === id).length]));
  }
});

test("search matches a parent name and links the parent even when inventory lives only below it", () => {
  const named = { ...catalog, categories: [{ ...root, name: "საჩითილე" }, branch, leaf, other] };
  const index = createSearchIndex(named);
  const result = searchCatalog(index, "საჩითილე", { exact: true });
  assert.equal(result.total, 1);
  assert.equal(result.categories[0]?.href, "/catalog/tree-a");
  assert.equal(result.categories[0]?.count, 1);
});
