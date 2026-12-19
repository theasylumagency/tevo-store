import { desc, eq, sql } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb, type StoreDatabase } from "@/db";
import { applyCategoryPreferences } from "./category-preferences";
import { categoryPreferences, khidiConnections, storeCatalogs } from "@/db/schema";
import { resolveSales, type SaleSnapshot } from "./sale-model";
import type { Tx } from "./lock";

/** Limit the revision history before joining it against the much larger publication. */
export function latestCategoryRevision(db: StoreDatabase, storeId: string) {
  return db.select({ storeId: categoryPreferences.storeId, revision: categoryPreferences.revision, document: categoryPreferences.document })
    .from(categoryPreferences).where(eq(categoryPreferences.storeId, storeId))
    .orderBy(desc(categoryPreferences.revision)).limit(1).as("menu");
}

export const publicColumns = { catalog: storeCatalogs.published, windows: storeCatalogs.saleWindows };

// A connection and its first verified publication become usable together. Read only a
// boolean, never credentials. A disconnected or replacement store cannot sell old data.
function columns(storeId: string) {
  const bound = storeId === "agrotrade" ? sql<boolean>`exists (
    select 1 from ${khidiConnections} where ${khidiConnections.storeId} = ${storeCatalogs.storeId}
      and ${khidiConnections.active}->>'storeKey' = ${storeCatalogs.pairedStoreKey}
      and ${storeCatalogs.published}->'source'->>'mode' = 'showcase'
      and coalesce(${khidiConnections.active}->>'catalogReady', 'true') = 'true'
  )` : sql<boolean>`true`;
  return { ...publicColumns, bound };
}

function publicSnapshot({ catalog, windows, bound }: SaleSnapshot & { bound: boolean }): SaleSnapshot {
  if (bound) return { catalog, windows };
  // Keep the last verified assortment and prices, but never infer stock from a file.
  return { windows, catalog: { ...catalog, source: { ...catalog.source, orders: undefined, preview: true },
    products: catalog.products.map(p => ({ ...p, availability: { status: "confirm_with_store", source: "preview" } })) } };
}

export async function readSaleSnapshot() {
  const db = await getDb(), storeId = getStore().id;
  const menu = latestCategoryRevision(db, storeId);
  const [row] = await db.select({ ...columns(storeId), preferences: menu.document }).from(storeCatalogs)
    .leftJoin(menu, eq(menu.storeId, storeCatalogs.storeId))
    .where(eq(storeCatalogs.storeId, storeId));
  if (!row) throw new Error("Store catalog has not been initialized");
  return publicSnapshot({ ...row, catalog: applyCategoryPreferences(row.catalog, row.preferences) });
}
export async function readPublication() {
  return resolveSales(await readSaleSnapshot(), Date.now());
}
export async function lockedPublication(tx: Tx, storeId: string) {
  const [row] = await tx.select(columns(storeId)).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId)).for("share");
  return row ? resolveSales(publicSnapshot(row), Date.now()) : null;
}
