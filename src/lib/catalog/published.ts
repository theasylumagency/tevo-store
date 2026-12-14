import { eq, sql } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb } from "@/db";
import { khidiConnections, storeCatalogs } from "@/db/schema";
import { resolveSales, type SaleSnapshot } from "./sale-model";
import type { Tx } from "./lock";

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
  const [row] = await db.select(columns(storeId)).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId));
  if (!row) throw new Error("Store catalog has not been initialized");
  return publicSnapshot(row);
}
export async function readPublication() {
  return resolveSales(await readSaleSnapshot(), Date.now());
}
export async function lockedPublication(tx: Tx, storeId: string) {
  const [row] = await tx.select(columns(storeId)).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId)).for("share");
  return row ? resolveSales(publicSnapshot(row), Date.now()) : null;
}
