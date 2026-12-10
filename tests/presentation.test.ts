import assert from "node:assert/strict";
import { test } from "node:test";
import { isIndustrialPresentation, resolveStorefrontPresentation } from "../src/config/presentation";

test("presentation defaults to standard when not explicitly selected", () => {
  assert.equal(resolveStorefrontPresentation(undefined), "standard");
  assert.equal(resolveStorefrontPresentation("standard"), "standard");
});

test("Asylum Lab is explicitly selected independently of store identity", () => {
  assert.equal(resolveStorefrontPresentation("asylum-lab"), "asylum-lab");
  for (const storeId of ["agro-trade", "asylum", "", "typo"]) {
    assert.throws(() => resolveStorefrontPresentation(storeId), /Unknown STOREFRONT_PRESENTATION/);
  }
});

test("Rodo is an independent explicit presentation; standard remains the default", () => {
  assert.equal(resolveStorefrontPresentation("rodo"), "rodo");
  assert.equal(resolveStorefrontPresentation("asylum-lab"), "asylum-lab");
  assert.equal(isIndustrialPresentation("rodo"), true);
  assert.equal(isIndustrialPresentation("asylum-lab"), true);
  assert.equal(isIndustrialPresentation("standard"), false);
});

test("AgroTrade has a separate editorial presentation", () => {
  assert.equal(resolveStorefrontPresentation("agrotrade"), "agrotrade");
  assert.equal(isIndustrialPresentation("agrotrade"), false);
});
