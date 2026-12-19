import { machineMenu, seasonAt } from "../src/presentations/agrotrade/selection";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import type { Catalog } from "../src/lib/catalog/types";
import { applyQuery, parseQuery } from "../src/lib/catalog/filters";
import { catalogPage, tireSizes } from "../src/presentations/agrotrade/catalog";

const catalog: Catalog = JSON.parse(readFileSync("data/catalog.json", "utf8"));
const slug = (s: string) => s.toLowerCase().replaceAll("_", "-");
const visible = catalog.products.filter(p => p.visible);
const navigation = catalog.categories.map(category => ({
  ...category, slug: slug(category.id), count: visible.filter(p => p.category === category.id).length,
  types: category.product_types.map(id => ({
    id, slug: slug(id), name: catalog.product_types.find(t => t.id === id)!.name_plural,
    count: visible.filter(p => p.product_type === id).length,
  })).filter(t => t.count),
}));

test("each regional cover represents the whole category and exposes every visible type once", () => {
  const files = new Set<string>();
  for (const category of navigation) {
    const page = catalogPage(category);
    assert.ok(page.scene);
    assert.ok(existsSync("public/agrotrade/regions/" + page.scene.file + ".webp"));
    files.add(page.scene.file);
    assert.equal(page.href, "/catalog/" + category.slug);
    assert.equal(page.name, category.name);
    assert.equal(page.count, category.count);
    assert.equal(page.types.length, category.types.length);
    assert.equal(page.types.reduce((sum, type) => sum + type.count, 0), category.count);
    for (const t of category.types) {
      const href = page.href + "/" + t.slug;
      assert.deepEqual(page.types.find(type => type.href === href), { name: t.name, count: t.count, href });
    }
  }
  assert.equal(files.size, navigation.length);
});

test("each mobile scene preserves the desktop framing with a smaller transfer", async () => {
  for (const category of navigation) {
    const name = catalogPage(category).scene!.file + ".webp";
    const desktop = readFileSync("public/agrotrade/regions/" + name);
    const mobile = readFileSync("public/agrotrade/regions/mobile/" + name);
    const [original, small] = await Promise.all([sharp(desktop).metadata(), sharp(mobile).metadata()]);
    assert.equal(small.format, "webp", name);
    assert.equal(small.width, 960, name);
    assert.equal(original.width * small.height, original.height * small.width, name);
    assert.ok(mobile.length < desktop.length / 2, name);
  }
});

test("the irrigation cover follows the category even when the pictured type changes or is absent", () => {
  const category = navigation.find(c => c.id === "SPRAYING_IRRIGATION")!;
  const pumps = category.types.find(t => t.id === "WATER_PUMP")!;
  const page = catalogPage(category);
  assert.equal(page.types[0].href, page.href + "/" + pumps.slug);
  assert.equal(page.types[0].count, pumps.count);
  assert.ok(page.count > pumps.count);
  const withoutPumps = catalogPage({ ...category, count: category.count - pumps.count, types: category.types.filter(t => t !== pumps) });
  assert.equal(withoutPumps.count, page.count - pumps.count);
  assert.equal(withoutPumps.href, page.href);
  assert.equal(withoutPumps.scene, page.scene);
  assert.ok(!withoutPumps.types.some(t => t.href === page.types[0].href));
});

test("size links lead to the exact tire facet, without tubes, hidden sizes or duplicates", () => {
  const tires = visible.filter(p => p.product_type === "TIRE");
  const sizes = tireSizes(visible);
  assert.ok(sizes.length > 1);
  const extra = { ...tires[0], attributes: { tire_size: "99.9-90" } };
  assert.deepEqual(tireSizes([...tires, ...tires, { ...extra, visible: false }, { ...extra, product_type: "TUBE" }]), sizes);
  for (const size of sizes) {
    const results = applyQuery(tires, parseQuery({ tire_size: size }, catalog), catalog);
    assert.ok(results.length && results.every(p => p.attributes.tire_size === size));
  }
});

test("saved machines list only exact published Khidi fits, with neither hidden nor duplicate parts", () => {
  const machine = visible.find(p => p.product_type === "MOTOBLOCK" && p.model && p.brand)!;
  const tire = visible.find(p => p.product_type === "TIRE")!;
  const relation = {type: "fits" as const, product_id:machine.id};
  const records = [machine, {...tire, relations:[relation,relation]},
    {...tire,id:"at-901",visible:false,relations:[relation]},
    {...tire,id:"at-902",relations:[{type:"same_size" as const, product_id:machine.id}]}];
  assert.deepEqual(machineMenu(records, "file")[0].parts, []);
  assert.deepEqual(machineMenu(records, "khidi_api")[0].parts, [{slug:tire.slug,name:tire.name,group:"საბურავები და დისკები"}]);
  assert.deepEqual(machineMenu([{...machine,visible:false},tire],"khidi_api"), []);
});

test("seasonal guides follow the calendar in Georgia, including rollover at local midnight", () => {
  for (const [time,type] of [["03-31T19:59","MOTOBLOCK"],["03-31T20:00","SPRAYER"],
    ["05-31T20:00","WATER_PUMP"],["08-31T20:00","FEED_MILL"],["10-31T20:00","MOTOBLOCK"]]) {
    assert.equal(seasonAt(Date.parse("2026-"+time+"Z")).type,type);
  }
});

test("a store photo replaces the regional attribution, child shortcuts keep their own URLs", () => {
  const parent = navigation[0];
  const child = { ...navigation[1], parent_id: parent.id };
  const page = catalogPage({ ...parent, photo: "homepage/tree.webp" }, [child]);
  assert.equal(page.scene, undefined);
  assert.equal(page.photo, "homepage/tree.webp");
  assert.equal(page.href, "/catalog/" + parent.slug);
  assert.deepEqual(page.types, [{ name: child.name, count: child.count, href: "/catalog/" + child.slug }]);
  assert.equal(catalogPage({ ...parent, id: "CUSTOM" }, [], "originals/file.webp").photo, "originals/file.webp");
});
