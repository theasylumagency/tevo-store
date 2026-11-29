import assert from "node:assert/strict";
import test from "node:test";
import { buildBadges, personalizedBadge, tbilisiDay, validDay } from "../src/lib/badges/model";
import { initialHome, localTime } from "../src/lib/homepage/model";
import type { Product } from "../src/lib/catalog/types";

const day = "2026-12-02", start = localTime(day + "T00:00"), dayMs = 86400_000;
function product(id: string, fields: Partial<Product> = {}) {
  return { id, name: id, visible: true, category: "soil", product_type: "MOTOBLOCK", brand: "brand", model: id,
    price: { base: 130, promo: null, currency: "GEL" }, availability: { status: "in_stock" }, relations: [], ...fields } as Product;
}

test("one editorial label respects Tbilisi midnight, seasonal membership, visibility and first publication", () => {
  assert.equal(tbilisiDay(start - 1), "2026-12-01");
  assert.equal(tbilisiDay(start), day);
  assert.equal(validDay("2026-02-30"), false);
  const p = product("at-1"), doc = initialHome();
  doc.layouts.catalog.push("seasonal");
  Object.assign(doc.seasonal, { start: day + "T00:00", end: "2026-12-04T00:00", text: "სეზონის სამუშაო", ids: [p.id] });
  const picks = [{ day, productId: p.id, reason: "დღის სამუშაო" }];
  const get = (now: number) => buildBadges([p], doc, picks, [{ productId: p.id, since: start-dayMs }], [], now).get(p.id)?.badge;
  assert.equal(get(start-1)?.kind, "new");
  assert.deepEqual(get(start), { kind: "daily", detail: "დღის სამუშაო" });
  assert.equal(get(start + dayMs)?.kind, "seasonal");
  doc.seasonal.ids = [];
  assert.equal(get(start + dayMs)?.kind, "new");
  assert.equal(get(start + 13*dayMs), undefined);
  p.visible = false;
  assert.equal(get(start), undefined);
});

test("frequent purchases require distinct orders and rank independently within each category", () => {
  const products = [1,2,3,4,5,6].map(id => product(String(id), { category: id === 6 ? "other" : "soil" }));
  const sales = products.map((p,i) => ({ id: p.id, units: i === 0 ? 500 : 20, orders: i + 4 }));
  const badges = buildBadges(products, initialHome(), [], [], sales, start);
  assert.deepEqual([...badges.keys()].sort(), ["3","4","5","6"]);
});

test("only a direct component-to-visible-model fit can override another badge", () => {
  const machine = product("at-1"), hidden = product("at-2", { visible: false });
  const part = product("at-3", { product_type: "TIRE", relations: [
    { type: "fits", product_id: machine.id }, { type: "fits", product_id: hidden.id },
    { type: "same_size", product_id: "at-4" },
  ] });
  const unrelated = product("at-4", { relations: [{ type: "accessory", product_id: part.id }] });
  const state = buildBadges([machine, hidden, part, unrelated], initialHome(), [{ day, productId: part.id, reason: "reason" }], [], [], start).get(part.id);
  assert.deepEqual(state?.fits, [{ id: machine.id, name: machine.name }]);
  assert.equal(personalizedBadge(state, "", [machine.id])?.kind, "fits");
  assert.equal(personalizedBadge(state, unrelated.id, [machine.id])?.kind, "daily");
  assert.equal(personalizedBadge(state, "", [])?.kind, "daily");
});
