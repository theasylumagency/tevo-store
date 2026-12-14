import "server-only";
import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { catalogEdits, catalogHistory, khidiConnections, priceHistory, storeCatalogs } from "@/db/schema";
import { getStore } from "@/config/store";
import { readCatalogInput } from "./bootstrap";
import { CatalogInputError, prepareCatalog, prepareProduct, type PriceRule, type ProductEdits } from "./publication";
import { samePrice } from "./pricing";
import { canonicalActivationIds, isShowcaseCatalog, type Product } from "./types";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { materializeCanonicalGalleries, materializeReviewedGalleries, prefetchCanonicalGalleries } from "@/lib/khidi/reviewed-media";
import { EmptyPairedCatalog, readAutomaticCatalog, readPairedCanonicalPhoto, readPairedReviewPhoto, readPairedShowcase, verifyShowcaseBinding } from "@/lib/khidi/showcase";
import { lockedCatalog, nextCatalogVersion, forStore, type Tx, type StoreRow } from "./lock";
import { recordDebuts } from "./debuts";
import { reconcileSales } from "./sales";

export { lockedCatalog, nextCatalogVersion } from "./lock";
const editKey = (id: string) => and(eq(catalogEdits.storeId, getStore().id), eq(catalogEdits.productId, id));
const historyKey = (id: string | null) => and(eq(catalogHistory.storeId, getStore().id),
  id === null ? isNull(catalogHistory.productId) : eq(catalogHistory.productId, id));

async function rebuild(tx: Tx, row: StoreRow, source = row.source, globalRule = row.globalRule) {
  const overrides = await tx.select({ id: catalogEdits.productId, live: catalogEdits.live }).from(catalogEdits)
    .where(eq(catalogEdits.storeId, row.storeId));
  return prepareCatalog(source, new Map(overrides.map(o => [o.id, o.live])), globalRule, nextCatalogVersion(row));
}

async function recordPrices(tx: Tx, storeId: string, before: Product[], after: Product[],
  reason: typeof priceHistory.$inferInsert.reason) {
  const previous = new Map(before.map(p => [p.id, p]));
  const changes: (typeof priceHistory.$inferInsert)[] = [];
  for (const product of after) {
    const old = previous.get(product.id);
    if (!samePrice(old?.price, product.price)) changes.push({ storeId, productId: product.id,
      name: product.name, reason, before: old?.price ?? null, after: product.price });
    previous.delete(product.id);
  }
  for (const removed of previous.values()) changes.push({ storeId, productId: removed.id,
    name: removed.name, reason, before: removed.price, after: null });
  for (let i = 0; i < changes.length; i += 500) {
    await tx.insert(priceHistory).values(changes.slice(i, i + 500));
  }
}

type ShowcaseSelection = { digest: string; version: string; binding: string };
export async function importCatalog(selection?: ShowcaseSelection, onlyActiveShowcase = false) {
  const db = await getDb();
  const [observed] = await db.select({ digest: storeCatalogs.digest, source: storeCatalogs.source, pairedStoreKey: storeCatalogs.pairedStoreKey })
    .from(storeCatalogs).where(forStore());
  const active = isShowcaseCatalog(observed.source);
  const storeId = getStore().id;
  const automatic = storeId === "agrotrade";
  const [connection] = automatic ? await db.select({ active: khidiConnections.active }).from(khidiConnections)
    .where(eq(khidiConnections.storeId, storeId)) : [];
  const binding = connection?.active;
  // Once a Hub publication exists, neither a restart nor a disconnection can restore the file.
  if (automatic && !binding && (active || observed.pairedStoreKey)) return false;
  if (onlyActiveShowcase && !active && !binding) return false;
  const allowBrowse = !active || observed.source.source.transition === "catalog_readonly";
  const paired = selection ? await readPairedShowcase()
    : binding ? await readAutomaticCatalog(allowBrowse)
    : active ? await readPairedShowcase() : null;
  const upstream = paired?.input ?? await readCatalogInput();
  let input = upstream;
  if (paired) {
    if (automatic) {
      if (binding?.id !== paired.binding || (observed.pairedStoreKey && observed.pairedStoreKey !== paired.storeKey)) {
        throw new CatalogInputError("მაღაზიის კავშირი შეიცვალა. წინა კატალოგი შენარჩუნებულია.");
      }
      if (!upstream.source.products.length) throw new EmptyPairedCatalog("ხიდის კატალოგი ცარიელია.");
      // A fresh installation has no local copies of already active canonical photos.
      await prefetchCanonicalGalleries(upstream.source, (id, digest) =>
        readPairedCanonicalPhoto(paired.binding, paired.storeKey, id, digest));
    }
    if (active && observed.pairedStoreKey===paired.storeKey) {
      const incoming=new Set(canonicalActivationIds(upstream.source));
      if(canonicalActivationIds(observed.source).some(id=>!incoming.has(id))) {
        throw new CatalogInputError("ხიდის კანონიკური გადასვლის ისტორია შეიცვალა. ძველი მონაცემები არ აღდგება.");
      }
    }
    const reviewed = await materializeReviewedGalleries(upstream.source,
      observed.pairedStoreKey === paired.storeKey && active ? observed.source : null,
      (productId, digest) => readPairedReviewPhoto(paired.binding, paired.storeKey, productId, digest));
    const source=await materializeCanonicalGalleries(reviewed);
    if (automatic && source.products.length !== upstream.source.products.length) {
      throw new CatalogInputError("ფოტოების მიღება ჯერ არ დასრულებულა.");
    }
    input = { source, digest: createHash("sha256").update(JSON.stringify(source)).digest("hex") };
  }
  return db.transaction(async tx => {
    const row = await lockedCatalog(tx);
    let reconnected = false;
    if (paired) {
      const current = await verifyShowcaseBinding(tx, row.storeId, paired.binding);
      if (automatic && !current.catalogReady) {
        await tx.update(khidiConnections).set({ active: { ...current, catalogReady: true } })
          .where(eq(khidiConnections.storeId, row.storeId));
        reconnected = true;
      }
    } else if (automatic) {
      const [current] = await tx.select({ active: khidiConnections.active }).from(khidiConnections)
        .where(eq(khidiConnections.storeId, row.storeId)).for("share");
      if (current?.active || row.pairedStoreKey) return false;
    }
    if (selection && (!input.source.products.length || upstream.digest !== selection.digest ||
        paired?.binding !== selection.binding || row.published.generated_at !== selection.version)) {
      throw new CatalogInputError("კატალოგი შეიცვალა ან ცარიელია. ხელახლა ნახეთ შედარება.");
    }
    if ((paired?.storeKey ?? null) === row.pairedStoreKey) {
      if (input.digest === row.digest) return reconnected;
      // A retained gallery comes from jsonb, which can reorder object keys. Photo order still matters.
      if (paired && isDeepStrictEqual(input.source, row.source)) return reconnected;
    }
    if (observed.digest !== row.digest) throw new CatalogInputError("პარალელურად დასრულდა სხვა იმპორტი. თავიდან გაუშვი განახლება.");
    const publication = await rebuild(tx, row, input.source);
    if (automatic && paired && !publication.published.products.some(p => p.visible)) {
      throw new EmptyPairedCatalog("გამოსაქვეყნებელი პროდუქტები ჯერ არ არის.");
    }
    const previous = new Set(row.published.products.filter(p => p.visible).map(p => p.id));
    await recordDebuts(tx, row.storeId, publication.published.products.filter(p => p.visible && !previous.has(p.id)), new Date());
    await recordPrices(tx, row.storeId, row.published.products, publication.published.products, "import");
    await tx.update(storeCatalogs).set({ ...input, ...publication, pairedStoreKey: paired?.storeKey ?? null, saleWindows: await reconcileSales(tx, row, input.source, publication.published, "იმპორტი"), policyVersion: row.policyVersion + 1 }).where(forStore());
    return true;
  });
}

function checkRevision(expected: string, actual: string) {
  if (expected !== actual) throw new CatalogInputError("ვერსია შეიცვალა. განაახლე გვერდი და გადაამოწმე ცვლილებები.");
}

export async function setGlobalRule(rule: PriceRule | null, expected: string, actor: string) {
  const db = await getDb();
  await db.transaction(async tx => {
    const row = await lockedCatalog(tx);
    checkRevision(expected, row.published.generated_at);
    if (rule?.kind === row.globalRule?.kind && rule?.amount === row.globalRule?.amount) return;
    const publication = await rebuild(tx, row, row.source, rule);
    await recordPrices(tx, row.storeId, row.published.products, publication.published.products, "global");
    await tx.update(storeCatalogs).set({ ...publication, saleWindows: await reconcileSales(tx, row, row.source, publication.published, actor), globalRule: rule, policyVersion: row.policyVersion + 1 }).where(forStore());
    await tx.insert(catalogHistory).values({ storeId: row.storeId, edits: rule ? { rule } : {}, actor });
  });
}

export async function adminCatalog() {
  const db = await getDb();
  const [row] = await db.select().from(storeCatalogs).where(forStore());
  const edits = await db.select().from(catalogEdits).where(eq(catalogEdits.storeId, row.storeId));
  return { row, checkedAt: Date.now(), edits: new Map(edits.map(e => [e.productId, e])) };
}

export async function adminPricing() {
  const db = await getDb();
  const [row] = await db.select().from(storeCatalogs).where(forStore());
  const prices = await db.select().from(catalogHistory).where(historyKey(null)).orderBy(desc(catalogHistory.id)).limit(10);
  return { row, prices };
}

export async function publishedPriceHistory(productId?: string, beforeId?: number) {
  const db = await getDb();
  return db.select().from(priceHistory).where(and(eq(priceHistory.storeId, getStore().id),
    productId ? eq(priceHistory.productId, productId) : undefined,
    beforeId ? lt(priceHistory.id, beforeId) : undefined)).orderBy(desc(priceHistory.id)).limit(31);
}

export async function editorProduct(id: string) {
  const db = await getDb();
  // A single snapshot keeps the displayed source, publication and edit token consistent.
  return db.transaction(async tx => {
    const [row] = await tx.select().from(storeCatalogs).where(forStore()).for("share");
    const source = row.source.products.find(p => p.id === id);
    const published = row.published.products.find(p => p.id === id);
    if (!source || !published) return null;
    const [edit] = await tx.select().from(catalogEdits).where(editKey(id));
    const history = await tx.select().from(catalogHistory).where(historyKey(id)).orderBy(desc(catalogHistory.id));
    return { source, published, sale: row.saleWindows[id], checkedAt: Date.now(), version: row.published.generated_at, applied: row.pricing[id], globalRule: row.globalRule, edit, history,
      token: row.policyVersion + "/" + (edit?.revision ?? 0) };
  });
}

type Change = { type: "save"; edits: ProductEdits } | { type: "publish" } | { type: "restore"; id: number };

function snapshot({ name, subtitle, features, description, price }: Product) {
  return { name, subtitle, features, description, price };
}

export async function recordProductVersion(tx: Tx, storeId: string, previousProduct: Product, product: Product,
  previousEdits: ProductEdits, edits: ProductEdits, actor: string) {
  const [previous] = await tx.select({ id: catalogHistory.id }).from(catalogHistory).where(historyKey(product.id)).limit(1);
  if (!previous) await tx.insert(catalogHistory).values({
    storeId, productId: product.id, edits: previousEdits, resolved: snapshot(previousProduct), actor: "source",
  });
  await tx.insert(catalogHistory).values({ storeId, productId: product.id, edits, resolved: snapshot(product), actor });
}

export async function changeProduct(id: string, expected: string, change: Change, actor: string) {
  const db = await getDb();
  await db.transaction(async tx => {
    // Imports, store-wide rules and edits take the same store lock before checking versions.
    const row = await lockedCatalog(tx);
    const source = row.source.products.find(p => p.id === id);
    if (!source) throw new CatalogInputError("პროდუქტი მიმდინარე წყაროში აღარ არის.");
    const [edit] = await tx.select().from(catalogEdits).where(editKey(id));
    checkRevision(expected, row.policyVersion + "/" + (edit?.revision ?? 0));
    let draft = edit?.draft ?? null;
    let live = edit?.live ?? {};
    let voiceItemId = edit?.voiceItemId ?? null;
    if (change.type === "restore") {
      const [version] = await tx.select().from(catalogHistory).where(and(historyKey(id), eq(catalogHistory.id, change.id)));
      if (!version) throw new CatalogInputError("ვერსია ვერ მოიძებნა.");
      draft = version.edits;
    } else if (change.type === "save") {
      draft = change.edits;
    } else {
      if (!draft) throw new CatalogInputError("ჯერ შეინახე მონახაზი.");
      const { product, applied } = prepareProduct(source, draft, row.globalRule);
      const oldPublic = row.published.products.find(p => p.id === id)!;
      const published = { ...row.published, generated_at: nextCatalogVersion(row),
        products: row.published.products.map(p => p.id === id ? product : p) };
      await recordPrices(tx, row.storeId, [oldPublic], [product], "product");
      await tx.update(storeCatalogs).set({ published, saleWindows: await reconcileSales(tx, row, row.source, published, actor), pricing: { ...row.pricing, [id]: applied } }).where(forStore());
      await recordProductVersion(tx, row.storeId, oldPublic, product, live, draft, actor);
      if (live.description !== draft.description) voiceItemId = null;
      live = draft;
      draft = null;
    }
    if (draft) prepareProduct(source, draft, row.globalRule); // validate the price before accepting the draft
    const values = { draft, live, voiceItemId, revision: (edit?.revision ?? 0) + 1 };
    await tx.insert(catalogEdits).values({ storeId: row.storeId, productId: id, ...values })
      .onConflictDoUpdate({ target: [catalogEdits.storeId, catalogEdits.productId], set: values });
  });
}
