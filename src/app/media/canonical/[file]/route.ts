import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { readReviewedPhoto } from "@/lib/khidi/reviewed-media";

export async function GET(_request: Request, { params }: RouteContext<"/media/canonical/[file]">) {
  const file = (await params).file;
  const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!/^[a-f0-9]{64}\.webp$/.test(file)) return notFound();
  const db = await getDb();
  const [published] = await db.select({ storeId: schema.storeCatalogs.storeId }).from(schema.storeCatalogs)
    .where(and(eq(schema.storeCatalogs.storeId, getStore().id), sql`EXISTS (
      SELECT 1 FROM jsonb_array_elements(${schema.storeCatalogs.published}->'products') p
      WHERE p->>'visible' = 'true' AND p->>'catalog_origin' = 'canonical' AND p->'media' @> ${JSON.stringify([{file:"canonical/" + file}])}::jsonb
    )`));
  if (!published) return notFound();
  const bytes = await readReviewedPhoto(file,"canonical");
  if (!bytes) return notFound();
  return new Response(new Uint8Array(bytes), { headers: {
    "Content-Type": "image/webp", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff",
  } });
}
