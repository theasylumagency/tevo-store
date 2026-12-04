import assert from "node:assert/strict";
import test from "node:test";
import { existsSync } from "node:fs";
import { initialHome, normalizeHome, rodoFilmTitleDefaults, valikoDefaults } from "../src/lib/homepage/model";
import { parseHome } from "../src/lib/homepage/validation";

test("RODO gets independent film titles for old documents without changing Lab", () => {
  const { rodoFilmTitles: oldField, ...old } = initialHome();
  void oldField;
  assert.deepEqual(normalizeHome(old).rodoFilmTitles, rodoFilmTitleDefaults);
  assert.deepEqual(parseHome(old).rodoFilmTitles, rodoFilmTitleDefaults);
  assert.deepEqual(normalizeHome(old).valiko.filmTitles, valikoDefaults.filmTitles);
  const edited = initialHome();
  edited.rodoFilmTitles.nino = "სხვა სათაური";
  assert.equal(parseHome(edited).rodoFilmTitles.nino, "სხვა სათაური");
});
test("all four approved RODO assets are bundled", () => {
  for (const name of ["hero-image", "valiko-cover", "goga-cover", "nino-cover"]) assert.ok(existsSync("public/rodo/v3/" + name + ".webp"));
});
