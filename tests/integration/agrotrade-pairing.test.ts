import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { getDb, schema } from "../../src/db";
import { startPairing, refreshPairing } from "../../src/lib/khidi/pairing";
import { pollAgrotrade, syncPairedCatalog } from "../../src/lib/khidi/agrotrade";
import { importCatalog } from "../../src/lib/catalog/editorial";
import { readPublication, lockedPublication } from "../../src/lib/catalog/published";
import { isKnownPath, knownRoutes } from "../../src/lib/catalog/routes";
import { hasStaffReservations, type Catalog } from "../../src/lib/catalog/types";
import { applyQuery, buildFacets, parseQuery, facetValues } from "../../src/lib/catalog/filters";
import { queryForFacetCounts, listingHref } from "../../src/lib/catalog/filter-state";
import { quotePublication } from "../../src/lib/orders/quote";
import { createSearchIndex } from "../../src/lib/catalog/search";
import { resolveChoiceProducts } from "../../src/lib/choices/presentation";
import { productLd } from "../../src/lib/structured-data";

test("AgroTrade publishes only its approved catalog, recovers without the admin tab and keeps stock store-scoped", async t => {
  Object.assign(process.env, { STORE_ID: "agrotrade", STOREFRONT_PRESENTATION: "agrotrade",
    DATABASE_URL: "pglite:memory", CATALOG_SOURCE: "file", PUBLIC_BASE_URL: "https://shop.example",
    SESSION_SECRET: "local-test-pairing-secret" });
  const db = await getDb();
  const before = await readPublication();
  assert.equal(before.source.preview, true);
  assert.ok(before.products.every(p => p.availability.source === "preview"));
  const original = before.products.find(p => p.visible)!;
  assert.ok(createSearchIndex(before).products.every(p => p.hideAvailability));
  assert.ok(resolveChoiceProducts([original.id], before, new Set()).products[0].hideAvailability);
  assert.equal(isKnownPath("/p/" + original.slug, await knownRoutes()), true);

  const feed: Catalog = JSON.parse(await readFile("data/catalog.json", "utf8"));
  feed.products = feed.products.filter(p => p.visible).slice(0, 3);
  const [first, second, third] = feed.products;
  first.slug = "replacement-slug";
  first.name = "მოტობლოკი შერჩეული";
  first.price = { currency: "GEL", base: 849, promo: null };
  first.availability = { status: "in_stock", available_to_sell: 1 };
  second.availability = { status: "out_of_stock", available_to_sell: 0 };
  third.availability = { status: "confirm_with_store", available_to_sell: null };
  const source = { kind: "khidi_api", mode: "showcase", transition: "canonical_v1",
    canonical_activated_ids: [], orders: "staff_reservation" };
  const pairedUrl = "https://api.khidi.app/api/v1/storefront/";
  let store = "store-42";
  let bearer = "", approved = false, disconnected = false, hybridStatus = 404, empty = true;
  let calls = 0, invalidations = 0, canonicalReads = 0;
  const invalidate = () => { invalidations++; };
  const absent = "a".repeat(64);
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(init.redirect, "error");
    const header = new Headers(init.headers).get("authorization");
    if (url === pairedUrl + "pairing") {
      if (init.method === "POST") {
        bearer = header!;
        return Response.json({ state: "PENDING" }, { status: 202 });
      }
      if (header !== bearer) return Response.json({ error: "UNAUTHORIZED" }, { status: 401 });
      return Response.json({ state: disconnected ? "DISCONNECTED" : approved ? "APPROVED" : "PENDING", store });
    }
    assert.equal(header, bearer);
    calls++;
    if (url === pairedUrl + store + "/catalog") {
      canonicalReads++;
      return Response.json({ ...feed, source: { kind: "khidi_api" }, products: empty ? [] : [
        { ...first, canonical_gallery: [{ file: "canonical/" + absent + ".webp", role: "main", width: 800, position: 1 }] },
        second, third
      ] });
    }
    if (url === pairedUrl + store + "/catalog?product=" + first.id + "&photo=" + absent) {
      return new Response(null, { status: 404 });
    }
    assert.equal(url, pairedUrl + store + "/showcase?mode=hybrid");
    return Response.json({ ...feed, source, products: empty ? [] : feed.products }, { status: hybridStatus });
  });
  await pollAgrotrade(invalidate);
  assert.equal((await startPairing("AAAA-BBBB-CCCC-DDDD-EEEE-FFFF", "test")).state, "PENDING");
  assert.equal((await pollAgrotrade(invalidate)).connected, false);
  assert.equal(calls, 0);
  approved = true;
  // A valid connection with no assignments must not blank the sample store.
  assert.equal((await pollAgrotrade(invalidate)).catalog, "empty");
  assert.deepEqual(await readPublication(), before);
  assert.equal(invalidations, 0);
  empty = false;
  const browse = await pollAgrotrade(invalidate);
  assert.equal(browse.catalog, "browse");
  assert.equal(browse.products, 3);
  const initial = await readPublication();
  assert.equal(hasStaffReservations(initial), false);
  assert.equal(initial.products[0].availability.status, "in_stock");
  assert.equal(initial.products[0].photo_selection_pending, true);
  assert.deepEqual(initial.products[0].media, []);
  assert.equal(invalidations, 1);
  assert.equal(isKnownPath("/p/" + original.slug, await knownRoutes()), false);
  assert.equal(isKnownPath("/p/replacement-slug", await knownRoutes()), true);
  hybridStatus = 200;
  const live = await syncPairedCatalog(await refreshPairing(), invalidate);
  assert.equal(live.catalog, "live");
  const catalog = await readPublication();
  assert.equal(hasStaffReservations(catalog), true);
  assert.equal(invalidations, 2);
  assert.equal(catalog.products.length, 3);
  assert.equal(catalog.products[0].price.base, 849);
  assert.equal(catalog.products[0].name, first.name);
  assert.deepEqual(await db.transaction(tx => lockedPublication(tx, "agrotrade")), catalog);
  assert.deepEqual((await db.select().from(schema.storeCatalogs)).map(row => row.pairedStoreKey), [store]);
  assert.equal(await importCatalog(), false);
  assert.equal((await readPublication()).generated_at, catalog.generated_at);

  const index = createSearchIndex(catalog);
  assert.deepEqual(index.products.map(p => p.availability), ["in_stock", "out_of_stock", "confirm_with_store"]);
  const saved = resolveChoiceProducts(feed.products.map(p => p.id), catalog, new Set());
  assert.doesNotMatch(JSON.stringify({ saved, index }), /available_to_sell|sealedBearer|store-42/);
  assert.match(JSON.stringify(productLd(first, { brand: null, images: [], storeName: "test" })), /InStock/);
  const filter = parseQuery({ in_stock: "1" }, catalog, true);
  assert.deepEqual(applyQuery(catalog.products, filter, catalog).map(p => p.id), [first.id]);
  assert.equal(buildFacets(catalog.products, [], filter, catalog, new Map(), true)
    .find(f => f.key === "in_stock")?.options[0].count, 1);
  assert.deepEqual(facetValues(third, "in_stock"), []);
  assert.equal(listingHref("/search", queryForFacetCounts(filter, "type")), "/search?in_stock=1");
  assert.deepEqual(parseQuery({ in_stock: "1" }, catalog).filters, {});
  const quote = quotePublication(feed.products.map(p => ({ productId: p.id, qty: 2 })), catalog);
  assert.deepEqual(quote.problems.map(p => p.kind), ["qty_clamped", "unavailable", "stock_unconfirmed"]);

  // No downgrade to another feed or the seed file, even after a deploy revalidation.
  const previousReads = canonicalReads;
  for (const code of [404, 401, 503]) {
    hybridStatus = code;
    assert.equal((await pollAgrotrade(invalidate)).catalog, "retry");
    assert.deepEqual(await readPublication(), catalog);
  }
  assert.equal(canonicalReads, previousReads);
  hybridStatus = 200;
  first.availability.available_to_sell = 0;
  assert.equal((await pollAgrotrade(invalidate)).catalog, "retry");
  assert.deepEqual(await readPublication(), catalog);
  first.availability.status = "out_of_stock";
  assert.equal((await pollAgrotrade(invalidate)).catalog, "live");
  assert.equal((await readPublication()).products[0].availability.status, "out_of_stock");
  assert.equal(invalidations, 3);
  disconnected = true;
  assert.equal((await pollAgrotrade(invalidate)).connected, false);
  assert.equal(await importCatalog(), false);
  const offline = await readPublication();
  assert.equal(offline.products.length, 3);
  assert.equal(offline.products[0].slug, first.slug);
  assert.ok(offline.products.every(p => p.availability.status === "confirm_with_store"));
  assert.equal(hasStaffReservations(offline), false);
  assert.equal(invalidations, 4);
  assert.equal((await startPairing("AAAA-BBBB-CCCC-DDDD-EEEE-0000", "test")).state, "PENDING");
  disconnected = false;
  assert.equal((await pollAgrotrade(invalidate)).catalog, "live");
  assert.equal(invalidations, 5);
  assert.equal((await readPublication()).products[0].availability.status, "out_of_stock");
  // A new invitation cannot silently swap another shop's stock into the existing publication.
  assert.equal((await startPairing("AAAA-BBBB-CCCC-DDDD-EEEE-0001", "test")).state, "PENDING");
  store = "store-43";
  first.name = "Other shop";
  assert.equal((await pollAgrotrade(invalidate)).catalog, "retry");
  const protectedCatalog = await readPublication();
  assert.equal(invalidations, 6);
  assert.equal(protectedCatalog.source.preview, true);
  assert.equal(hasStaffReservations(protectedCatalog), false);
  assert.equal(protectedCatalog.products[0].name, catalog.products[0].name);
  assert.deepEqual((await db.select().from(schema.storeCatalogs)).map(row => row.pairedStoreKey), ["store-42"]);
});
