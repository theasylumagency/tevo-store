import { eq } from "drizzle-orm";
import type { StoreDatabase } from "@/db";
import { storeCatalogs } from "@/db/schema";
import { getStore } from "@/config/store";
export type Tx = Parameters<Parameters<StoreDatabase["transaction"]>[0]>[0];
export type StoreRow = typeof storeCatalogs.$inferSelect;
export const forStore = () => eq(storeCatalogs.storeId, getStore().id);
export async function lockedCatalog(tx: Tx) {
  const [row] = await tx.select().from(storeCatalogs).where(forStore()).for("update");
  if (!row) throw new Error("Missing store catalog");
  return row;
}

export function nextCatalogVersion(row: StoreRow) {
  return new Date(Math.max(Date.now(), Date.parse(row.published.generated_at) + 1)).toISOString();
}

