import { eq } from "drizzle-orm";
import { getStore } from "@/config/store";
import { getDb } from "@/db";
import { storeCatalogs } from "@/db/schema";
import { resolveSales } from "./sale-model";
import type { Tx } from "./lock";

export const publicColumns = { catalog: storeCatalogs.published, windows: storeCatalogs.saleWindows };
/** Only the local store's prepared catalog and public price windows are selected. */
export async function readSaleSnapshot() {
  const db = await getDb();
  const [row] = await db.select(publicColumns).from(storeCatalogs).where(eq(storeCatalogs.storeId, getStore().id));
  if (!row) throw new Error("Store catalog has not been initialized");
  return row;
}
export async function readPublication() {
  return resolveSales(await readSaleSnapshot(), Date.now());
}
export async function lockedPublication(tx: Tx, storeId: string) {
  const [row] = await tx.select(publicColumns).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId)).for("share");
  return row ? resolveSales(row, Date.now()) : null;
}
