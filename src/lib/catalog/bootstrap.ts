// Imported by the database initializer. A store with a publication can restart with its input offline.
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { StoreDatabase } from "@/db";
import { storeCatalogs } from "@/db/schema";
import { getStore } from "@/config/store";
import { prepareCatalog, validateImport } from "./publication";
import { recordDebuts } from "./debuts";
import { createCatalogSource, type CatalogSource } from "./source";

export async function readCatalogInput(input: CatalogSource = createCatalogSource()) {
  const source = validateImport(await input.load());
  const digest = createHash("sha256").update(JSON.stringify(source)).digest("hex");
  return { source, digest };
}

export async function bootstrapCatalog(db: StoreDatabase) {
  const storeId = getStore().id;
  const [existing] = await db.select({ id: storeCatalogs.storeId }).from(storeCatalogs).where(eq(storeCatalogs.storeId, storeId));
  if (existing) return;
  const input = await readCatalogInput();
  const publication = prepareCatalog(input.source, new Map(), null, input.source.generated_at);
  await db.transaction(async tx => {
    const inserted = await tx.insert(storeCatalogs).values({ storeId, ...input, ...publication }).onConflictDoNothing()
      .returning({ id: storeCatalogs.storeId });
    if (inserted.length) await recordDebuts(tx, storeId, publication.published.products, null);
  });
}
