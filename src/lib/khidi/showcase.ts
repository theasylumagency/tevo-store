import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { readCatalogInput } from "@/lib/catalog/bootstrap";
import { CatalogInputError } from "@/lib/catalog/publication";
import { canonicalActivationIds, hasStaffReservations, isShowcaseCatalog, type Product } from "@/lib/catalog/types";
import type { Tx } from "@/lib/catalog/lock";
import { unseal } from "./credentials";
import { canonicalGalleryReady } from "./reviewed-media";

export class EmptyPairedCatalog extends CatalogInputError {}
class ShowcaseNotEnabled extends CatalogInputError {}

async function readPairedResource(resource: "showcase" | "catalog") {
  const db = await getDb();
  const storeId = getStore().id;
  const [row] = await db.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId));
  const active = row?.active;
  if (!active || !/^[a-z0-9-]{2,64}$/.test(active.storeKey)) throw new CatalogInputError("ჯერ დააკავშირეთ მაღაზია ხიდთან.");
  const url = "https://api.khidi.app/api/v1/storefront/" + active.storeKey + "/" + resource + (resource === "showcase" ? "?mode=hybrid" : "");
  const input = await readCatalogInput({ async load() {
    const token = unseal(active.sealedBearer, storeId, active.id + ":bearer");
    const res = await fetch(url, { headers: { Authorization: "Bearer " + token },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
    if (resource === "showcase" && res.status === 404) {
      throw new ShowcaseNotEnabled("ამ მაღაზიისთვის შეკვეთების მიღება ჯერ არ არის ჩართული.");
    }
    if (!res.ok) throw new CatalogInputError("ხიდის კატალოგი მიუწვდომელია (HTTP " + res.status + ").");
    return res.json();
  } });
  return { input, binding: active.id, storeKey: active.storeKey };
}

export async function readPairedShowcase() {
  const result = await readPairedResource("showcase");
  const { input } = result;
  const activated = canonicalActivationIds(input.source);
  const ids = new Set(activated);
  const rawIds = input.source.source.canonical_activated_ids;
  if (!isShowcaseCatalog(input.source) || input.source.source.transition !== "canonical_v1" ||
      !Array.isArray(rawIds) || rawIds.length !== ids.size || activated.some(id=>!/^(?:at-[1-9]\d*|p-[a-f0-9]{32})$/.test(id)) ||
      input.source.products.some(p => {
    const qty = p.availability.available_to_sell;
    const expected = qty == null ? "confirm_with_store" : qty > 0 ? "in_stock" : "out_of_stock";
    const canonical=p.catalog_origin==="canonical";
    const invalidOrigin=canonical
      ? !ids.has(p.id) || p.canonical_active!==true || !p.canonical_gallery?.length || !!p.reviewed_gallery
      : ids.has(p.id) || !/^at-\d+$/.test(p.id) || !!p.canonical_gallery || !!p.canonical_active;
    return invalidOrigin || !p.visible || p.availability.status !== expected || (qty != null && !hasStaffReservations(input.source));
  })) {
    throw new CatalogInputError("ხიდის პასუხი სატესტო ვიტრინის პირობებს არ შეესაბამება.");
  }
  return result;
}

/** Read the authenticated store’s own published listings without granting order privileges. */
export async function readPairedCanonicalCatalog() {
  const result = await readPairedResource("catalog");
  if (result.input.source.source.kind !== "khidi_api" || isShowcaseCatalog(result.input.source) ||
      result.input.source.products.some(p => !p.visible)) {
    throw new CatalogInputError("ხიდის პასუხი სრულ კატალოგს არ შეესაბამება.");
  }
  return result;
}

/** A newly approved store may only have access to its own canonical catalog.
 * Never substitute another feed after a hybrid handover or on an auth/network error. */
export async function readAutomaticCatalog(allowBrowse: boolean) {
  try {
    return await readPairedShowcase();
  } catch (error) {
    if (!allowBrowse || !(error instanceof ShowcaseNotEnabled)) throw error;
  }
  const result = await readPairedCanonicalCatalog();
  const catalog = result.input.source;
  const products = catalog.products.map(product => {
    const qty = product.availability.available_to_sell;
    const expected = qty == null ? "confirm_with_store" : qty > 0 ? "in_stock" : "out_of_stock";
    if (product.availability.status !== expected || product.reviewed_gallery || product.catalog_origin) {
      throw new CatalogInputError("კატალოგში ხელმისაწვდომობა ან ფოტოები გადასამოწმებელია.");
    }
    // Do not forward vendor media URLs. Download only verified, digest-addressed plans.
    return { ...product, media: [], ...(product.canonical_gallery ? { catalog_origin: "canonical" as const } : {}) };
  });
  const source = { ...catalog, products,
    source: { kind: "khidi_api", mode: "showcase", transition: "catalog_readonly" } };
  return { ...result, input: { ...result.input, source } };
}

export async function verifyShowcaseBinding(tx: Tx, storeId: string, binding: string) {
  const [row] = await tx.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId)).for(storeId === "agrotrade" ? "update" : "share");
  if (row?.active?.id !== binding) throw new CatalogInputError("ხიდთან კავშირი შეიცვალა. თავიდან შეამოწმეთ კატალოგი.");
  return row.active;
}


/** Same bound store/credential as the catalog; no URL supplied by the feed is followed. */
export async function readPairedReviewPhoto(binding: string, storeKey: string, productId: string, digest: string) {
  if (!/^[a-z0-9-]{2,64}$/.test(storeKey) || !/^at-[1-9]\d{0,15}$/.test(productId) || !/^[a-f0-9]{64}$/.test(digest)) {
    throw new Error("Invalid reviewed photo reference");
  }
  const storeId = getStore().id;
  const db = await getDb();
  const [row] = await db.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId));
  const active = row?.active;
  if (!active || active.id !== binding || active.storeKey !== storeKey) throw new Error("Photo binding changed");
  const token = unseal(active.sealedBearer, storeId, active.id + ":bearer");
  const url = "https://api.khidi.app/api/v1/storefront/" + storeKey + "/showcase?product=" + productId + "&photo=" + digest;
  return fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(4000) });
}


/** Prepared for canonical activation: never follow an image URL from the catalog. */
export async function readPairedCanonicalPhoto(binding: string, storeKey: string, productId: string, digest: string) {
  if (!/^[a-z0-9-]{2,64}$/.test(storeKey) || !/^(?:at-[1-9]\d{0,15}|p-[a-f0-9]{32})$/.test(productId) ||
      !/^[a-f0-9]{64}$/.test(digest)) throw new Error("Invalid canonical photo reference");
  const storeId = getStore().id;
  const db = await getDb();
  const [row] = await db.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId));
  const active = row?.active;
  if (!active || active.id !== binding || active.storeKey !== storeKey) throw new Error("Photo binding changed");
  const token = unseal(active.sealedBearer, storeId, active.id + ":bearer");
  const url = "https://api.khidi.app/api/v1/storefront/" + storeKey + "/catalog?product=" + productId + "&photo=" + digest;
  return fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(5000) });
}


/** Acknowledge only a complete local plan for the currently active paired catalog. */
export async function activatePairedCanonical(binding:string,storeKey:string,product:Product) {
  if (!/^(?:at-[1-9]\d{0,15}|p-[a-f0-9]{32})$/.test(product.id) || !await canonicalGalleryReady(product)) return false;
  const db=await getDb(), storeId=getStore().id;
  return db.transaction(async tx=>{
    const [catalog]=await tx.select({key:schema.storeCatalogs.pairedStoreKey,source:schema.storeCatalogs.source})
      .from(schema.storeCatalogs).where(eq(schema.storeCatalogs.storeId,storeId)).for("share");
    if(catalog?.key!==storeKey || !isShowcaseCatalog(catalog.source) || catalog.source.source.transition!=="canonical_v1") return false;
    const [row]=await tx.select({active:schema.khidiConnections.active}).from(schema.khidiConnections)
      .where(eq(schema.khidiConnections.storeId,storeId)).for("share");
    const active=row?.active;
    if(!active || active.id!==binding || active.storeKey!==storeKey || !/^[a-z0-9-]{2,64}$/.test(storeKey)) return false;
    const token=unseal(active.sealedBearer,storeId,active.id+":bearer");
    const res=await fetch("https://api.khidi.app/api/v1/storefront/"+storeKey+"/showcase",{
      method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json","Idempotency-Key":randomUUID()},
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000),
      body:JSON.stringify({action:"activate_canonical",productId:product.id,gallery:product.canonical_gallery!.map(m=>m.file)})
    });
    if(res.status===409) return false;
    if(!res.ok) throw new Error("Canonical activation unavailable");
    return (await res.json())?.activated===true;
  });
}
