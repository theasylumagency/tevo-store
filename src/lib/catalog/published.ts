import { desc, eq } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb, type StoreDatabase } from "@/db";
import { applyCategoryPreferences } from "./category-preferences";
import { categoryPreferences, storeCatalogs } from "@/db/schema";
import { resolveSales } from "./sale-model";
import type { Tx } from "./lock";

/** Limit the revision history before joining it against the much larger publication. */
export function latestCategoryRevision(db: StoreDatabase, storeId: string) {
  return db.select({ storeId: categoryPreferences.storeId, revision: categoryPreferences.revision, document: categoryPreferences.document })
    .from(categoryPreferences).where(eq(categoryPreferences.storeId, storeId))
    .orderBy(desc(categoryPreferences.revision)).limit(1).as("menu");
}

export const publicColumns = { catalog: storeCatalogs.published, windows: storeCatalogs.saleWindows };
/** A single snapshot of the store, its public prices and latest local menu. */
export async function readSaleSnapshot() {
  const db = await getDb(), storeId = getStore().id;
  const menu = latestCategoryRevision(db, storeId);
  const [row] = await db.select({ ...publicColumns, preferences: menu.document }).from(storeCatalogs)
    .leftJoin(menu, eq(menu.storeId, storeCatalogs.storeId))
    .where(eq(storeCatalogs.storeId, storeId));
  if (!row) throw new Error("Store catalog has not been initialized");
  return { catalog: applyCategoryPreferences(row.catalog, row.preferences), windows: row.windows };
}
export async function readPublication() {
  return resolveSales(await readSaleSnapshot(), Date.now());
}
export async function lockedPublication(tx: Tx, storeId: string) {
  const [row] = await tx.select(publicColumns).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId)).for("share");
  return row ? resolveSales(row, Date.now()) : null;
}
