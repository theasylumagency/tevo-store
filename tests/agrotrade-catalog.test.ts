import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";
import type { Catalog, Product } from "../src/lib/catalog/types";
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

test("the regional catalogue pairs each scene with a real product type and keeps category links", () => {
  const files = new Set<string>();
  for (const category of navigation) {
    const page = catalogPage(category, visible);
    assert.ok(page.scene && page.feature);
    assert.ok(existsSync("public/agrotrade/regions/" + page.scene.file + ".webp"));
    files.add(page.scene.file);
    assert.equal(page.href, "/catalog/" + category.slug);
    assert.equal(page.feature.href, page.href + "/" + slug(page.scene.type));
    assert.ok(page.feature.count > 0);
    assert.equal(page.types.length, category.types.length - 1);
    const fallback = catalogPage({ ...category, types: category.types.filter(t => t.id !== page.scene!.type) }, visible);
    assert.equal(fallback.feature, undefined);
    assert.equal(fallback.scene, undefined);
    assert.equal(fallback.prices, null);
    assert.equal(fallback.href, page.href);
  }
  assert.equal(files.size, navigation.length);
});

test("each mobile scene preserves the desktop framing with a smaller transfer", async () => {
  for (const category of navigation) {
    const name = catalogPage(category, visible).scene!.file + ".webp";
    const desktop = readFileSync("public/agrotrade/regions/" + name);
    const mobile = readFileSync("public/agrotrade/regions/mobile/" + name);
    const [original, small] = await Promise.all([sharp(desktop).metadata(), sharp(mobile).metadata()]);
    assert.equal(small.format, "webp", name);
    assert.equal(small.width, 960, name);
    assert.equal(original.width * small.height, original.height * small.width, name);
    assert.ok(mobile.length < desktop.length / 2, name);
  }
});

test("the price range uses sale prices and excludes hidden, unavailable and unconfirmed paired products", () => {
  const cat = navigation.find(c => c.id === "AGRI_MACHINERY")!;
  const item = visible.find(p => p.product_type === "MOTOBLOCK")!;
  const priced: Product = { ...item, price: { currency: "GEL", base: 580, promo: 450 }, availability: { status: "in_stock", available_to_sell: 1 } };
  const excluded: Product[] = [
    { ...priced, visible: false, price: { ...priced.price, promo: 1 } },
    { ...priced, availability: { status: "out_of_stock" } },
    { ...priced, availability: { status: "in_stock", available_to_sell: 0 } },
    { ...priced, availability: { status: "confirm_with_store", available_to_sell: null } },
  ];
  assert.equal(catalogPage(cat, excluded).prices, null);
  assert.equal(catalogPage(cat, [priced, ...excluded]).prices, "450 ₾");
  assert.equal(catalogPage(cat, [priced, { ...priced, price: { ...priced.price, promo: null } }]).prices, "450 ₾ – 580 ₾");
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
