import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { readCatalogInput } from "@/lib/catalog/bootstrap";
import { CatalogInputError } from "@/lib/catalog/publication";
import { hasStaffReservations, isShowcaseCatalog } from "@/lib/catalog/types";
import type { Tx } from "@/lib/catalog/lock";
import { unseal } from "./credentials";

export async function readPairedShowcase() {
  const db = await getDb();
  const storeId = getStore().id;
  const [row] = await db.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId));
  const active = row?.active;
  if (!active || !/^[a-z0-9-]{2,64}$/.test(active.storeKey)) throw new CatalogInputError("ჯერ დააკავშირეთ მაღაზია ხიდთან.");
  const url = "https://api.khidi.app/api/v1/storefront/" + active.storeKey + "/showcase";
  const input = await readCatalogInput({ async load() {
    const token = unseal(active.sealedBearer, storeId, active.id + ":bearer");
    const res = await fetch(url, { headers: { Authorization: "Bearer " + token },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new CatalogInputError("ხიდის სატესტო კატალოგი მიუწვდომელია (HTTP " + res.status + ").");
    return res.json();
  } });
  if (!isShowcaseCatalog(input.source) || input.source.products.some(p => {
    const qty = p.availability.available_to_sell;
    const expected = qty == null ? "confirm_with_store" : qty > 0 ? "in_stock" : "out_of_stock";
    return !p.visible || p.availability.status !== expected || (qty != null && !hasStaffReservations(input.source));
  })) {
    throw new CatalogInputError("ხიდის პასუხი სატესტო ვიტრინის პირობებს არ შეესაბამება.");
  }
  return { input, binding: active.id, storeKey: active.storeKey };
}

export async function verifyShowcaseBinding(tx: Tx, storeId: string, binding: string) {
  const [row] = await tx.select({ active: schema.khidiConnections.active }).from(schema.khidiConnections)
    .where(eq(schema.khidiConnections.storeId, storeId)).for("share");
  if (row?.active?.id !== binding) throw new CatalogInputError("ხიდთან კავშირი შეიცვალა. თავიდან შეამოწმეთ კატალოგი.");
}
