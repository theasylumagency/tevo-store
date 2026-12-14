import { DECISION_TASKS } from "@/lib/decisions/tasks";
import { AGROTRADE_INTENT_TIMEOUT_MS, canAskModel, isIntent, knownIntent, MAX_QUERY } from "@/lib/catalog/search-intent";
import { getStorefrontPresentation } from "@/config/presentation";
import { sameStore, withinLimit, readBounded } from "@/lib/catalog/search-request";
import { searchIntentConfig } from "@/lib/catalog/search-provider";
import { scrubPhrase, type ModelMiss } from "@/lib/analytics/search-sample";
import { getIndex } from "@/lib/catalog";

export async function POST(req: Request) {
  if (!sameStore(req)) return new Response(null, { status: 403 });
  const none = (reason: ModelMiss) => Response.json({ meaning: null, reason });
  const config = searchIntentConfig();
  if (!config || !withinLimit("search-intent-request", 250)) return none("empty/skipped");
  try {
    const body = await readBounded(req, 2048);
    if (!body) return none("empty/skipped");
    const query = await body.text();
    if (query.length > MAX_QUERY || !canAskModel(query) || knownIntent(query)) return none("empty/skipped");
    if (!withinLimit("search-intent-paid", 30) || !withinLimit("search-intent-day", 1500, 86400000)) return none("empty/skipped");
    const allowed = [...DECISION_TASKS.map(t => t.id), "unknown"];
    // Offer only types and brands that have published products, so a guess always leads somewhere.
    const { catalog, visible } = await getIndex();
    const typeIds = new Set(visible.map(p => p.product_type)), brandIds = new Set(visible.map(p => p.brand).filter(Boolean));
    const types = catalog.product_types.filter(t => typeIds.has(t.id));
    const brands = catalog.brands.filter(b => brandIds.has(b.id));
    const agrotrade = getStorefrontPresentation() === "agrotrade";
    const timeout = AbortSignal.timeout(agrotrade ? AGROTRADE_INTENT_TIMEOUT_MS : 3000);
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST", signal: agrotrade ? AbortSignal.any([req.signal, timeout]) : timeout, cache: "no-store", redirect: "error",
      headers: { Authorization: "Bearer " + config.key, "Content-Type": "application/json" },
      body: JSON.stringify({ model: config.model, store: false,
        instructions: [
          "A shopper in a Georgian farm and garden equipment store typed or dictated a search. Map it onto the store's catalog so the store can show the right products. Never recommend or invent products.",
          "task: the work the shopper wants to do, if they describe one. Use unknown for unclear or unrelated requests, negation, several different tasks, or a machine they already own.",
          "type: the product type they name or clearly describe, in any case form, transliteration or wording; otherwise none.",
          "brand: the brand they name, even misheard or misspelled in dictation (for example „ჰირომიკო“ for Hiromiki); otherwise none. Do not guess a brand they did not try to name.",
          "Tasks: " + DECISION_TASKS.map(t => t.id + "=" + t.title).join(", "),
          "Types: " + types.map(t => t.id + "=" + t.name).join(", "),
          "Brands: " + brands.map(b => b.id + "=" + b.name + (b.name_ka ? "/" + b.name_ka : "")).join(", "),
        ].join("\n"),
        input: scrubPhrase(query), max_output_tokens: 120,
        text: { format: { type: "json_schema", name: "search_meaning", strict: true, schema: { type: "object",
          properties: { task: { type: "string", enum: allowed }, type: { type: "string", enum: [...types.map(t => t.id), "none"] },
            brand: { type: "string", enum: [...brands.map(b => b.id), "none"] } },
          required: ["task", "type", "brand"], additionalProperties: false } } } }),
    });
    if (!response.ok) return none("empty/unavailable");
    const data = await response.json();
    if (data.status !== "completed") return none("empty/unavailable");
    const message = data.output?.find((item: {type: string}) => item.type === "message");
    const reply = JSON.parse(message?.content?.find((c: {type: string}) => c.type === "output_text")?.text ?? "{}");
    if (isIntent(reply.task) && allowed.includes(reply.task)) return Response.json({ meaning: reply.task });
    const type = types.some(t => t.id === reply.type) ? reply.type : undefined;
    const brand = brands.some(b => b.id === reply.brand) ? reply.brand : undefined;
    if (type || brand) return Response.json({ meaning: null, ...(type ? { type } : {}), ...(brand ? { brand } : {}) });
    return none(reply.task === "unknown" ? "empty/unknown" : "empty/unavailable");
  } catch { return none("empty/unavailable"); }
}
