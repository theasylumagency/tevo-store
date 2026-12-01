import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getStore } from "@/config/store";
import { intents, searchProductIdPattern, SEARCH_VERSION } from "@/lib/catalog/search-intent";
import { readBounded, sameStore, withinLimit } from "@/lib/catalog/search-request";
import { modelMisses, scrubPhrase, searchOrigins, searchOutcomes } from "@/lib/analytics/search-sample";

const id = z.uuid();
const sku = z.string().regex(searchProductIdPattern);
const items = z.array(sku).max(12);
const phrase = z.string().max(240).transform(scrubPhrase);
const record = z.object({ action: z.literal("record"), id, version: z.enum(["ka-1", "ka-2", "ka-3", "ka-4", SEARCH_VERSION]),
  source: z.enum(["text", "voice"]), origin: z.enum(searchOrigins), phrase, dictated: phrase, context: z.array(sku).max(250), shown: items,
  method: z.string().max(60).refine(s => ["direct", "named-type", "recognized", "model/recognized", "corrected", "empty", "suggestion", ...modelMisses, ...intents, ...intents.map(x=>"model/"+x)].includes(s)),
  count: z.int().min(0).max(100000), elapsed: z.int().min(0).max(60000) });
const outcome = z.object({ action: z.literal("outcome"), id, outcome: z.enum(searchOutcomes), detail: phrase });
export async function POST(req: Request) {
  if (!sameStore(req)) return new Response(null, { status: 403 });
  if (req.headers.get("dnt") === "1" || req.headers.get("sec-gpc") === "1") return new Response(null, { status: 204 });
  if (!withinLimit("search-samples", 1000)) return new Response(null, { status: 429 });
  try {
    const bytes = await readBounded(req, 8192);
    if (!bytes) return new Response(null, { status: 413 });
    const parsed = z.discriminatedUnion("action", [record, outcome]).safeParse(JSON.parse(await bytes.text()));
    if (!parsed.success) return new Response(null, { status: 400 });
    const data = parsed.data;
    const db = await getDb();
    const table = schema.searchSamples;
    const { id: storeId, showReview: review } = getStore();
    if (data.action === "record") {
      const { action: _action, ...row } = data;
      await db.insert(table).values({ ...row, storeId, review }).onConflictDoNothing();
    } else {
      const value = data.outcome;
      if (value === "opened" && !sku.safeParse(data.detail).success) return new Response(null, { status: 400 });
      const changes = value === "reformulated" ? { reformulation: data.detail }
        : value === "opened" || value === "category" ? { opened: value === "category" ? "category" : data.detail }
        : { feedback: value };
      await db.update(table).set(changes).where(and(eq(table.id, data.id), eq(table.storeId, storeId), eq(table.review, review)));
    }
    return new Response(null, { status: 204 });
  } catch (error) { return new Response(null, { status: error instanceof SyntaxError ? 400 : 503 }); }
}
