import assert from "node:assert/strict";
import test from "node:test";
import { categoryIntroModel, typeIntroModel } from "../src/lib/catalog/intro";

test("category intro retains real type counts and canonical links in editorial order", () => {
  const intro = categoryIntroModel({ name: "ტექნიკა", slug: "agri-machinery", types: [
    { id: "MOTOBLOCK", slug: "motoblock", name: "მოტობლოკები", count: 12 },
    { id: "WATER_PUMP", slug: "water-pump", name: "ტუმბოები", count: 4 },
  ] }, 16);
  assert.equal(intro.kind, "category");
  assert.equal(intro.count, 16);
  assert.deepEqual(intro.links.map(link => [link.href, link.count]), [
    ["/catalog/agri-machinery/motoblock", 12], ["/catalog/agri-machinery/water-pump", 4],
  ]);
});

test("type intro retains the relevant work advice without unrelated parts advice", () => {
  const intro = typeIntroModel({ id: "MOTOBLOCK", name_plural: "მოტობლოკები" }, 12);
  assert.equal(intro.kind, "type");
  assert.equal(intro.title, "მოტობლოკები");
  assert.equal(intro.count, 12);
  assert.ok(intro.links.some(link => link.href === "/choose/soil"));
  assert.ok(!intro.links.some(link => link.href === "/choose/parts"));
});
