import "server-only";
import { cache } from "react";
import { eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { forStore, type Tx } from "@/lib/catalog/lock";
import { getStore } from "@/config/store";
import { currentTariff } from "./remote";

/** A null tariff alone cannot distinguish a standalone shop from an outage.
 * Check both the active connection and the catalog's persisted binding.
 * No credentials or remote identifiers are sent to the customer. */
export async function allowsLocalPickup(tx?: Tx) {
  if (getStore().id === "agrotrade") return false;
  const db = tx ?? await getDb();
  const { storeCatalogs, khidiConnections } = schema;
  const [row] = await db.select({
    noBinding: isNull(storeCatalogs.pairedStoreKey),
    noConnection: isNull(khidiConnections.active),
  }).from(storeCatalogs).leftJoin(khidiConnections, eq(khidiConnections.storeId, storeCatalogs.storeId))
    .where(forStore());
  return row?.noBinding === true && row?.noConnection === true;
}

/** Reuse one live tariff across the header, product and delivery details in this render. */
export const deliveryInfo = cache(async () => {
  const tariff = await currentTariff();
  return { tariff, localPickup: !tariff && await allowsLocalPickup().catch(() => false) };
});
