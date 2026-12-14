import "server-only";
import { getStore } from "@/config/store";
import { importCatalog } from "@/lib/catalog/editorial";
import { readPublication } from "@/lib/catalog/published";
import { hasStaffReservations } from "@/lib/catalog/types";
import { connectionView, refreshPairing } from "./pairing";
import type { PairingView } from "./types";
import { EmptyPairedCatalog } from "./showcase";

// This is an operational policy of this store. A theme change must not opt another store in.
export function automaticCatalog() {
  return getStore().id === "agrotrade";
}

/** Both admin actions and the authenticated notifier run this, including after a restart.
 * Pairing has its own durable state: a failed feed never consumes a second invitation. */
export async function syncPairedCatalog(pairing: PairingView, invalidate: () => void): Promise<PairingView> {
  if (!automaticCatalog()) return pairing;
  // Invalidate the previous binding even if the replacement feed is still empty.
  if (pairing.replacedActive) invalidate();
  if (!pairing.connected) return pairing;
  try {
    const changed = await importCatalog(undefined, true);
    if (changed) invalidate();
    const catalog = await readPublication();
    if (catalog.source.preview) return { ...pairing, catalog: "retry" };
    return { ...pairing, catalog: hasStaffReservations(catalog) ? "live" : "browse",
      products: catalog.products.filter(p => p.visible).length };
  } catch (error) {
    return { ...pairing, catalog: error instanceof EmptyPairedCatalog ? "empty" : "retry" };
  }
}

export async function pollAgrotrade(invalidate: () => void) {
  const current = await connectionView();
  if (!current.connected && current.state !== "PENDING" && current.state !== "SUBMITTING") return current;
  return syncPairedCatalog(await refreshPairing(), invalidate);
}
