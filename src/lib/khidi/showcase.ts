import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { readCatalogInput } from "@/lib/catalog/bootstrap";
import { CatalogInputError } from "@/lib/catalog/publication";
import { hasStaffReservations, isShowcaseCatalog } from "@/lib/catalog/types";
import type { Tx } from "@/lib/catalog/lock";
import { unseal } from "./credentials";

async function readPairedResource(resource: "showcase" | "catalog") {
  const db = await getDb();
  const storeId = getStore().id;
  const [row] = await db.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId));
  const active = row?.active;
  if (!active || !/^[a-z0-9-]{2,64}$/.test(active.storeKey)) throw new CatalogInputError("ჯერ დააკავშირეთ მაღაზია ხიდთან.");
  const url = "https://api.khidi.app/api/v1/storefront/" + active.storeKey + "/" + resource;
  const input = await readCatalogInput({ async load() {
    const token = unseal(active.sealedBearer, storeId, active.id + ":bearer");
    const res = await fetch(url, { headers: { Authorization: "Bearer " + token },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new CatalogInputError("ხიდის კატალოგი მიუწვდომელია (HTTP " + res.status + ").");
    return res.json();
  } });
  return { input, binding: active.id, storeKey: active.storeKey };
}

export async function readPairedShowcase() {
  const result = await readPairedResource("showcase");
  const { input } = result;
  if (!isShowcaseCatalog(input.source) || input.source.products.some(p => {
    const qty = p.availability.available_to_sell;
    const expected = qty == null ? "confirm_with_store" : qty > 0 ? "in_stock" : "out_of_stock";
    return !/^at-\d+$/.test(p.id) || !p.visible || p.availability.status !== expected || (qty != null && !hasStaffReservations(input.source));
  })) {
    throw new CatalogInputError("ხიდის პასუხი სატესტო ვიტრინის პირობებს არ შეესაბამება.");
  }
  return result;
}

/** Preview only: no catalog activation or write to the store's publication. */
export async function readPairedCanonicalCatalog() {
  const result = await readPairedResource("catalog");
  if (result.input.source.source.kind !== "khidi_api" || isShowcaseCatalog(result.input.source) ||
      result.input.source.products.some(p => !p.visible)) {
    throw new CatalogInputError("ხიდის პასუხი სრულ კატალოგს არ შეესაბამება.");
  }
  return result;
}

export async function verifyShowcaseBinding(tx: Tx, storeId: string, binding: string) {
  const [row] = await tx.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId)).for("share");
  if (row?.active?.id !== binding) throw new CatalogInputError("ხიდთან კავშირი შეიცვალა. თავიდან შეამოწმეთ კატალოგი.");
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
