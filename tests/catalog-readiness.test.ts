import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { compareCanonicalCatalog } from "../src/lib/khidi/catalog-readiness";
import type { Catalog } from "../src/lib/catalog/types";

test("canonical comparison preserves IDs, detects price and address changes and checks local media", async () => {
  const fixture: Catalog = JSON.parse(await readFile("data/catalog.json", "utf8"));
  const [a, b, c] = fixture.products.filter(p => p.visible);
  const active: Catalog = { ...fixture, products: [a, b] };
  const canonical: Catalog = { ...fixture, products: [
    { ...a, slug: a.slug + "-verified", price: { currency: "GEL", base: null, promo: null },
      media: [{ file: "originals/new.webp", role: "main", position: 1 }],
      availability: { status: "confirm_with_store" } },
    { ...c, media: [{ file: "originals/present.webp", role: "main", position: 1 }] },
  ] };
  const report = compareCanonicalCatalog(active, canonical, new Set(["originals/present.webp"]));
  assert.equal(report.activeCount, 2);
  assert.equal(report.retainedCount, 1);
  assert.deepEqual(report.absent.map(p => p.id), [b.id]);
  assert.deepEqual(report.added.map(p => p.id), [c.id]);
  assert.deepEqual(report.changedSlugs.map(p => p.id), [a.id]);
  assert.ok(report.missingPrice.some(p => p.id === a.id));
  assert.ok(report.stockUnconfirmed.some(p => p.id === a.id));
  assert.deepEqual(report.missingMain.map(p => p.id), [a.id]);
  assert.deepEqual(report.missingMedia, ["originals/new.webp"]);
  assert.equal(active.products[0].slug, a.slug);
});
