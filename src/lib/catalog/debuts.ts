import { productDebuts } from "@/db/schema";
import type { Tx } from "./lock";
import type { Product } from "./types";

export async function recordDebuts(tx: Tx, storeId: string, products: Product[], firstPublished: Date | null) {
  const values = products.map(p => ({ storeId, productId: p.id, firstPublished }));
  for (let i = 0; i < values.length; i += 500) {
    await tx.insert(productDebuts).values(values.slice(i, i + 500)).onConflictDoNothing();
  }
}
