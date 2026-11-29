import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveStorefrontPresentation } from "../src/config/presentation";

test("presentation defaults to standard when not explicitly selected", () => {
  assert.equal(resolveStorefrontPresentation(undefined), "standard");
  assert.equal(resolveStorefrontPresentation("standard"), "standard");
});

test("Asylum Lab is explicitly selected independently of store identity", () => {
  assert.equal(resolveStorefrontPresentation("asylum-lab"), "asylum-lab");
  for (const storeId of ["rodo", "agro-trade", "asylum", "", "typo"]) {
    assert.throws(() => resolveStorefrontPresentation(storeId), /Unknown STOREFRONT_PRESENTATION/);
  }
});
