import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { getStore } from "../src/config/store";
import type { Catalog, Product } from "../src/lib/catalog/types";
import { initialHome } from "../src/lib/homepage/model";
import { buildHomePresentation } from "../src/lib/homepage/presentation-model";

const source: Catalog = JSON.parse(readFileSync("data/catalog.json", "utf8"));
const sample = source.products.find(p => p.product_type === "MOTOBLOCK")!;
const offer: Product = {
  ...sample, id: "fixture-offer", slug: "fixture-offer", brand: "fixture-brand", model: "TEST",
  visible: true, price: { currency: "GEL", base: 100, promo: 90 }, availability: { status: "in_stock" },
};
const unavailable: Product = {
  ...offer, id: "fixture-unavailable", slug: "fixture-unavailable", availability: { status: "out_of_stock" },
};
const catalog: Catalog = { ...source, products: [offer, unavailable] };
const brands = new Map([["fixture-brand", "Fixture Brand"]]);
const types = new Map(catalog.product_types.map(t => [t.id, t]));
const nav = catalog.categories.filter(c => c.id === offer.category).map(c => ({
  ...c, slug: c.id.toLowerCase().replace(/_/g, "-"), count: 2,
  types: c.product_types.filter(id => id === offer.product_type).map(id => ({
    id, slug: id.toLowerCase().replace(/_/g, "-"), name: types.get(id)?.name_plural ?? id, count: 2,
  })),
}));
function sources(): Parameters<typeof buildHomePresentation>[2] {
  return {
    index: {
      catalog, visible: catalog.products, byId: new Map(catalog.products.map(p => [p.id, p])),
      bySlug: new Map(catalog.products.map(p => [p.slug, p])), types,
      categories: new Map(catalog.categories.map(c => [c.id, c])), brands,
    },
    nav, media: ["originals/fixture-mobile.webp"], sales: [offer.id], review: false,
    store: { ...getStore(), contact: { phone: null, email: null, hours: null, pickupAddress: null, serviceAddress: null } },
    badges: { byId: new Map(), dayProduct: undefined, seasonOpen: false },
  };
}

test("shared model preserves campaign eligibility, manual picks and safe targets", () => {
  const doc = initialHome();
  doc.preset = "offer";
  doc.offer.product = offer.id;
  doc.intro.photo = "originals/missing.webp";
  doc.intro.mobilePhoto = "originals/fixture-mobile.webp";
  doc.offer.photo = "originals/missing.webp";
  doc.offer.mobilePhoto = "originals/fixture-mobile.webp";
  doc.intro.target = { kind: "product", value: offer.id, label: "ნახვა" };
  doc.advice.target = { kind: "product", value: unavailable.id, label: "ნახვა" };
  doc.picks = { ...doc.picks, mode: "manual", ids: [unavailable.id, offer.id] };
  const open = buildHomePresentation(doc, true, sources());
  assert.equal(open.offer?.id, offer.id);
  assert.equal(open.primaryOffer, true);
  assert.deepEqual(open.picks.map(p => p.id), [offer.id]);
  assert.equal(open.introPhoto, doc.intro.mobilePhoto);
  assert.equal(open.offerPhoto, doc.offer.mobilePhoto);
  assert.equal(open.introTarget, "/p/" + offer.slug);
  assert.equal(open.hasIntroAction, true);
  assert.equal(open.adviceHref, null);
  const closed = buildHomePresentation(doc, false, sources());
  assert.equal(closed.offer, undefined);
  assert.equal(closed.primaryOffer, false);
  assert.ok(closed.sections.some(s => s.key === "picks" && s.fallback));
  assert.ok(!closed.sections.some(s => s.key === "offer"));
});

test("shared model retains editorial shortcuts, category fallback and actionable contacts", () => {
  const doc = initialHome();
  doc.preset = "guide";
  doc.guide.tasks = [{ type: "MOTOBLOCK", title: "ჩემი სამუშაო", text: "" }];
  doc.categoryIds = ["MISSING"];
  const input = sources();
  const view = buildHomePresentation(doc, true, input);
  assert.equal(view.primaryGuide, true);
  assert.deepEqual(view.categories, input.nav);
  assert.deepEqual(view.entryBrands, [{ id: "fixture-brand", name: "Fixture Brand" }]);
  assert.deepEqual(view.entryTasks[0], { id: "soil", title: "ჩემი სამუშაო" });
  assert.equal(view.contact.phone, null);
  assert.ok(!view.selectedServices.some(item => item.id === "contact"));
  input.store.contact.email = "test@example.com";
  const withContact = buildHomePresentation(doc, true, input);
  assert.equal(withContact.selectedServices.find(item => item.id === "contact")?.href, "mailto:test@example.com");
});

test("RODO's directory keeps featured categories first and includes the rest", () => {
  const doc = initialHome();
  const input = sources();
  input.nav = [...input.nav, { ...input.nav[0], id: "SECOND" }];
  doc.categoryIds = ["SECOND"];
  doc.intro.target = { kind: "catalog", value: "", label: "კატალოგი" };
  const rodo = buildHomePresentation(doc, false, { ...input, presentation: "rodo" });
  assert.deepEqual(rodo.categories.map(c => c.id), ["SECOND", nav[0].id]);
  assert.equal(rodo.introTarget, "#catalog");
  const standard = buildHomePresentation(doc, false, input);
  assert.deepEqual(standard.categories.map(c => c.id), ["SECOND"]);
  assert.equal(standard.introTarget, "/search");
});

test("a home category uses the store cover unless a home-specific cover is available", () => {
  const input = sources();
  const root = { ...input.nav[0], photo: "homepage/tree.webp" };
  const child = { ...root, id: "CHILD", parent_id: root.id };
  input.nav = [child, root];
  input.media.push(root.photo);
  const doc = initialHome();
  const view = buildHomePresentation(doc, false, { ...input, presentation: "rodo" });
  assert.deepEqual(view.categories, [root]);
  assert.deepEqual(view.childCategories[root.id], [child]);
  assert.deepEqual(view.categoryPhotos[root.id], { file: root.photo, editorial: true });
  doc.rodoCategoryPhotos[root.id] = "homepage/missing.webp";
  assert.equal(buildHomePresentation(doc, false, { ...input, presentation: "rodo" }).categoryPhotos[root.id].file, root.photo);
  doc.rodoCategoryPhotos[root.id] = input.media[0];
  assert.equal(buildHomePresentation(doc, false, { ...input, presentation: "rodo" }).categoryPhotos[root.id].file, input.media[0]);
  doc.categoryIds = [child.id];
  assert.deepEqual(buildHomePresentation(doc, false, input).categories, [child]);
});
